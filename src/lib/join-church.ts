import 'server-only'
import type { Invitation } from '@prisma/client'
import { prisma } from './prisma'
import { isLocalPasswordLoginAllowed, isOneMicrosoftTenant } from './sso'
import { currentOrgId } from './org-resolve'
import { roleInCurrentOrg } from './membership'
import { dropOwnerInvitations } from './platform/invite-owner'
import { lockTeam } from './team'

// Scoped to the church this request is for by lib/prisma.ts.
const openInvitationFor = (email: string) =>
  prisma.invitation.findFirst({
    where: { email, usedAt: null, expiresAt: { gt: new Date() } },
  })

/**
 * Whether a link or provider sign-in may go on: only for a member of this
 * church or somebody invited to it. Auth.js makes an account for any other.
 */
export async function mayComeIn(
  email: string | null | undefined,
  { provider, providerAccountId }: { provider: string; providerAccountId?: string },
): Promise<boolean> {
  if (!email || !(await currentOrgId())) return false
  const address = email.toLowerCase()
  const linked = providerAccountId
    ? await prisma.account.findUnique({
        where: { provider_providerAccountId: { provider, providerAccountId } },
        select: { userId: true },
      })
    : null
  // A multi-tenant Microsoft login proves no address, so only its link counts.
  // Looking the address up would tell whoever claims it whether it has an account.
  if (provider === 'microsoft-entra-id' && !isOneMicrosoftTenant() && !linked) return false
  const userId =
    linked?.userId ??
    (await prisma.user.findUnique({ where: { email: address }, select: { id: true } }))?.id
  if (userId && (await roleInCurrentOrg(userId))) return true
  return Boolean(await openInvitationFor(address))
}

/**
 * Adds the invited church to an account that has proved it is the invitee's.
 * A membership that already exists keeps its role while the church has an
 * administrator. False when the invitation has been used in the meantime.
 */
export async function joinChurch(
  userId: string,
  invitation: Pick<Invitation, 'id' | 'orgId' | 'role'>,
  { endPassword = false } = {},
) {
  const { id, orgId, role } = invitation
  return prisma.$transaction(async (tx) => {
    // One at a time, or the owner's invitation could be taken while it is being dropped.
    if (role === 'ADMIN') await lockTeam(tx, orgId)
    const claimed = await tx.invitation.updateMany({
      where: { id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    })
    if (!claimed.count) return false
    // A church with nobody in charge: an administrator invitation raises a member too.
    const leaderless = role === 'ADMIN' && !(await tx.membership.count({ where: { orgId, role } }))
    await tx.membership.upsert({
      where: { userId_orgId: { userId, orgId } },
      create: { userId, orgId, role },
      update: leaderless ? { role } : {},
    })
    if (role === 'ADMIN') await dropOwnerInvitations(tx, orgId)
    // Somebody else may have made this account with a Microsoft login carrying
    // this address. It must not open the church, nor may a session made with it.
    const removed = isOneMicrosoftTenant()
      ? 0
      : (await tx.account.deleteMany({ where: { userId, provider: 'microsoft-entra-id' } })).count
    if (removed || endPassword) {
      await tx.user.update({
        where: { id: userId },
        data: { sessionVersion: { increment: 1 }, ...(endPassword && { password: null }) },
      })
    }
    return true
  })
}

/**
 * For sign-ins that prove the address: an email link, or a provider that verified
 * it. An account with a password joins only by giving that password, because
 * whoever set it may not be the person who reads this address.
 */
export async function joinFromInvitation(email: string) {
  const address = email.toLowerCase()
  const invitation = await openInvitationFor(address)
  if (!invitation) return
  const user = await prisma.user.findUnique({
    where: { email: address },
    select: { id: true, password: true },
  })
  if (!user || (user.password && isLocalPasswordLoginAllowed())) return
  // A password still here means passwords are off. Whoever set it never proved
  // the address, so neither it nor its sessions may open this church.
  await joinChurch(user.id, invitation, { endPassword: Boolean(user.password) })
}
