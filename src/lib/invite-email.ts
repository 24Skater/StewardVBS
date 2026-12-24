import 'server-only'
import type { UserRole } from '@prisma/client'
import { prisma } from './prisma'
import { logger } from './logger'
import { isEmailSetUp, mailErrorFields, sendMail } from './mail'
import { tenantUrl } from './platform-domain'
import { escapeHtml } from './xss-protection'

export type Delivery = 'sent' | 'not-set-up' | 'failed'

interface Invite {
  orgId: string
  email: string
  role: UserRole
  token: string
  expiresAt: Date
}

const ROLES: Record<UserRole, string> = {
  ADMIN: 'an administrator, with full access',
  STAFF: 'a staff member, who can check in students',
  VIEWER: 'a viewer, who can look but not change anything',
}

/** The name an install carries until somebody gives the church one. */
const UNNAMED_CHURCH = 'Our Church'

/** The church's own address when hosted, and its name if anybody has given it one. */
async function churchFor(orgId: string) {
  const org = await prisma.org.findUnique({
    where: { id: orgId },
    select: { slug: true, name: true, settings: { select: { churchName: true } } },
  })
  const name = org?.settings?.churchName || (org?.name === UNNAMED_CHURCH ? null : org?.name)
  const base =
    (org && tenantUrl(org.slug)) ||
    (process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/+$/, '')
  return { name, base }
}

function compose(invite: Invite, inviter: string, church: string | null | undefined, link: string) {
  const until = invite.expiresAt.toLocaleString('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  })
  const team = church ? `${church} on Steward VBS` : 'Steward VBS'
  const opening = `${inviter} invited you to join ${team} as ${ROLES[invite.role]}.`
  const closing = `This link works until ${until} UTC, and only for this email address. If you did not expect this, you can ignore it.`
  return {
    to: invite.email,
    subject: `You are invited to join ${team}`,
    text: `${opening}\n\nCreate your account here:\n${link}\n\n${closing}\n`,
    html: `<p>${escapeHtml(opening)}</p><p><a href="${link}">Create your account</a></p><p>Or copy this address into your browser:<br>${link}</p><p>${closing}</p>`,
  }
}

/**
 * Emails an invitation that already exists. Never throws over the mail: the
 * administrator gets the link either way, and is told what happened to it.
 */
export async function deliverInvitation(invite: Invite, inviter: string) {
  const church = await churchFor(invite.orgId)
  const inviteUrl = `${church.base}/auth/register?token=${invite.token}`
  if (!isEmailSetUp()) return { delivery: 'not-set-up' as Delivery, inviteUrl }

  try {
    await sendMail(compose(invite, inviter, church.name, inviteUrl))
    return { delivery: 'sent' as Delivery, inviteUrl }
  } catch (error) {
    logger.error(mailErrorFields(error), 'Failed to send the invitation email')
    return { delivery: 'failed' as Delivery, inviteUrl }
  }
}
