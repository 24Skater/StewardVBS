import 'server-only'
import { auditLog } from './audit-log'
import type { UserRole } from './constants'
import { AppError, ForbiddenError, UnauthorizedError, ValidationError } from './errors'
import { requireOrgId } from './org-resolve'
import { prisma } from './prisma'

const NOT_ADMIN = 'You are no longer an administrator, so nothing was changed.'
const BUSY = 'The team was changed at the same moment. Check the list and try again.'
const GONE = 'That person is not on your team any more.'

/**
 * Whether the database gave up on a transaction: over a conflict (P2034) or
 * because it ran out of time (P2028). Trying again is the remedy.
 */
export const gaveUp = (error: unknown) => ['P2034', 'P2028'].includes((error as { code?: string }).code ?? '')

/** A caller chooses the value: `{ "not": "x" }` in a query matches every other person. */
function mustBeId(userId: unknown) {
  if (typeof userId !== 'string') throw new ValidationError(GONE)
}

/**
 * A server action that throws shows an error page with the message removed, so a
 * refusal is handed back as the sentence to show.
 */
export async function sentenceIfRefused(
  change: () => Promise<void>,
  notAllowed = NOT_ADMIN,
): Promise<string | undefined> {
  try {
    await change()
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) return notAllowed
    if (error instanceof AppError) return error.message
    if (gaveUp(error)) return BUSY
    throw error
  }
}

type Change = Parameters<Extract<Parameters<typeof prisma.$transaction>[0], (tx: never) => unknown>>[0]

/**
 * Lets one change to a church's team, or one invitation, happen at a time. First
 * in the transaction, whose end releases it, so what is read after it is current.
 */
export const lockTeam = (tx: Pick<Change, '$executeRaw'>, orgId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`team:${orgId}`}))`

/**
 * The person changing the team must still be an administrator when it changes.
 * Under the lock, because two who remove each other would both pass that check
 * and leave none, which reopens /setup to anybody.
 */
async function asAdmin<T>(actorId: string, userId: string, work: (tx: Change, member: Member) => Promise<T>) {
  const orgId = await requireOrgId()
  return prisma.$transaction(async (tx) => {
    await lockTeam(tx, orgId)
    if (!(await tx.membership.findFirst({ where: { userId: actorId, role: 'ADMIN' } }))) {
      throw new ForbiddenError()
    }
    // Scoped to this church, so an admin here cannot touch a role at another.
    const member = await tx.membership.findFirst({
      where: { userId },
      select: { id: true, role: true, user: { select: { email: true } } },
    })
    if (!member) throw new ValidationError(GONE)
    return work(tx, member)
  })
}

type Member = { id: string; role: string; user: { email: string } }

export async function changeRole(actorId: string, userId: string, role: UserRole) {
  mustBeId(userId)
  if (userId === actorId && role !== 'ADMIN') {
    throw new ValidationError('You cannot remove your own admin role.')
  }
  const before = await asAdmin(actorId, userId, async (tx, member) => {
    await tx.membership.update({ where: { id: member.id }, data: { role } })
    // Their open invitations for new administrators would outlast the demotion.
    if (member.role === 'ADMIN' && role !== 'ADMIN') {
      await tx.invitation.deleteMany({ where: { usedAt: null, invitedBy: userId, role: 'ADMIN' } })
    }
    // The role lives on the membership, the session that caches it on the login.
    await tx.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } })
    return member
  })
  await auditLog({
    userId: actorId,
    action: 'USER_ROLE_CHANGED',
    resourceType: 'User',
    resourceId: userId,
    details: { targetUserEmail: before.user.email, oldRole: before.role, newRole: role },
  })
}

/**
 * Takes away this church's membership only. The account is global, so it stays,
 * and without a membership it opens nothing here. Unused invitations to or from
 * the person go too, or they could let them back in.
 */
export async function removeMember(actorId: string, userId: string) {
  mustBeId(userId)
  if (userId === actorId) throw new ValidationError('You cannot remove yourself.')
  const removed = await asAdmin(actorId, userId, async (tx, member) => {
    await tx.membership.delete({ where: { id: member.id } })
    await tx.invitation.deleteMany({
      where: { usedAt: null, OR: [{ email: member.user.email.toLowerCase() }, { invitedBy: userId }] },
    })
    return member
  })
  await auditLog({
    userId: actorId,
    action: 'USER_REMOVED',
    resourceType: 'User',
    resourceId: userId,
    details: { targetUserEmail: removed.user.email, oldRole: removed.role },
  })
}
