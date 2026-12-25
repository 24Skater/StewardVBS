/**
 * The first administrator of a church the console signed up.
 *
 * An invitation and nothing else: no account is made, changed or looked up. The
 * address is proved when it is taken up, by the rules every invitation already
 * follows - an emailed link or a provider that verified it, and for an account
 * with a password, the mailed invitation and that password.
 */
import 'server-only'
import { randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'

/**
 * An invitation must name an account that sent it. This one belongs to no
 * church, has no password, and no mail can reach it (`.invalid` is reserved).
 */
const OWNER_INVITER = 'provisioning@steward.invalid'
export const OWNER_INVITER_NAME = 'Steward'

/** Nobody else may be invited or registered under it. */
export const isReserved = (email: string) => email.toLowerCase() === OWNER_INVITER

/** Nobody is there to send another, so it waits until it is taken up. */
export const NO_EXPIRY = new Date('9999-12-31T00:00:00Z')

/**
 * Once a church has an administrator, a waiting owner invitation would make a
 * second one, however much later.
 */
export const dropOwnerInvitations = (tx: Invitations, orgId: string) =>
  tx.invitation.deleteMany({ where: { orgId, usedAt: null, expiresAt: NO_EXPIRY } })

/** Either client's transaction. */
type Invitations = {
  invitation: { deleteMany(args: { where: Prisma.InvitationWhereInput }): PromiseLike<unknown> }
}

/** The open administrator invitation for this address, or null when the church has an administrator. */
export async function inviteOwner(tx: Prisma.TransactionClient, orgId: string, email: string) {
  if (await tx.membership.count({ where: { orgId, role: 'ADMIN' } })) {
    await dropOwnerInvitations(tx, orgId)
    return null
  }

  // Two churches can be provisioned at once: createMany skips the one already there.
  await tx.user.createMany({
    data: { email: OWNER_INVITER, name: OWNER_INVITER_NAME },
    skipDuplicates: true,
  })
  // The name is put back each time: it is what the owner sees as the sender.
  const { id: invitedBy } = await tx.user.update({
    where: { email: OWNER_INVITER },
    data: { name: OWNER_INVITER_NAME },
    select: { id: true },
  })

  // An address given earlier and since corrected must not stay open.
  await tx.invitation.deleteMany({ where: { orgId, invitedBy, usedAt: null, email: { not: email } } })

  const where = { orgId_email: { orgId, email } }
  const waiting = await tx.invitation.findUnique({ where })
  if (waiting && !waiting.usedAt && waiting.invitedBy === invitedBy) return waiting

  // Whoever sent an earlier invitation could read its link, so this one gets its own.
  const fresh = {
    role: 'ADMIN' as const,
    token: randomBytes(32).toString('hex'),
    expiresAt: NO_EXPIRY,
    invitedBy,
    usedAt: null,
  }
  return tx.invitation.upsert({ where, create: { orgId, email, ...fresh }, update: fresh })
}
