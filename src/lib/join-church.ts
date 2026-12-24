import 'server-only'
import type { Invitation } from '@prisma/client'
import { prisma } from './prisma'
import { isLocalPasswordLoginAllowed, isOneMicrosoftTenant } from './sso'

/**
 * Adds the invited church to an account that has proved it is the invitee's.
 * A membership that already exists keeps its role. False when the invitation
 * has been used in the meantime.
 */
export async function joinChurch(
  userId: string,
  invitation: Pick<Invitation, 'id' | 'orgId' | 'role'>,
  { endPassword = false } = {},
) {
  const { id, orgId, role } = invitation
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.invitation.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: new Date() },
    })
    if (!claimed.count) return false
    await tx.membership.upsert({
      where: { userId_orgId: { userId, orgId } },
      create: { userId, orgId, role },
      update: {},
    })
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
  // Scoped to the church this request is for by lib/prisma.ts.
  const invitation = await prisma.invitation.findFirst({
    where: { email: address, usedAt: null, expiresAt: { gt: new Date() } },
  })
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
