import 'server-only'
import type { Invitation } from '@prisma/client'
import { prisma } from './prisma'

/**
 * Adds the invited church to an account that has proved it is the invitee's.
 * A membership that already exists keeps its role.
 */
export async function joinChurch(userId: string, invitation: Pick<Invitation, 'id' | 'orgId' | 'role'>) {
  const { id, orgId, role } = invitation
  await prisma.$transaction(async (tx) => {
    await tx.membership.upsert({
      where: { userId_orgId: { userId, orgId } },
      create: { userId, orgId, role },
      update: {},
    })
    await tx.invitation.update({ where: { id }, data: { usedAt: new Date() } })
  })
}

/** For sign-ins that prove the address: an email link, or a provider that verified it. */
export async function joinFromInvitation(email: string) {
  const address = email.toLowerCase()
  // Scoped to the church this request is for by lib/prisma.ts.
  const invitation = await prisma.invitation.findFirst({
    where: { email: address, usedAt: null, expiresAt: { gt: new Date() } },
  })
  if (!invitation) return
  const user = await prisma.user.findUnique({ where: { email: address }, select: { id: true } })
  if (user) await joinChurch(user.id, invitation)
}
