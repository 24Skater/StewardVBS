import 'server-only'
import type { UserRole } from '@prisma/client'
import { prisma } from './prisma'
import { logger } from './logger'
import { isEmailSetUp, mailErrorFields, sendMail } from './mail'
import { checkRateLimit } from './rate-limit'
import { linkBase } from './platform-domain'
import { NO_EXPIRY } from './platform/invite-owner'
import { escapeHtml } from './xss-protection'

export type Delivery = 'sent' | 'not-set-up' | 'failed' | 'limited' | 'no-address'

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

const PER_ADDRESS = { windowMs: 10 * 60 * 1000, maxRequests: 3 }
/** Enough to invite a whole team in one sitting. */
const PER_CHURCH = { windowMs: 60 * 60 * 1000, maxRequests: 50 }

/**
 * Seconds before another invitation may be mailed to this address, or 0.
 * Keyed on the address, not the invitation, which is new each time somebody is
 * invited again. The limiter adds the church to the key.
 */
export async function mailWait(email: string): Promise<number> {
  if (!isEmailSetUp()) return 0
  try {
    for (const [key, limit] of [
      [`invite-mail:${email}`, PER_ADDRESS],
      ['invite-mail-all', PER_CHURCH],
    ] as const) {
      const result = await checkRateLimit(key, limit)
      if (!result.success) return result.retryAfter ?? limit.windowMs / 1000
    }
  } catch {
    // An install without Redis can still send: only signed-in admins get here.
    logger.warn('Invitation mail limit not checked: Redis is unavailable')
  }
  return 0
}

/** The church's own address when hosted, and its name if anybody has given it one. */
async function churchFor(orgId: string) {
  const org = await prisma.org.findUnique({
    where: { id: orgId },
    select: { slug: true, name: true, settings: { select: { churchName: true } } },
  })
  const name = org?.settings?.churchName || (org?.name === UNNAMED_CHURCH ? null : org?.name)
  return { name, base: linkBase(org?.slug) }
}

function compose(invite: Invite, inviter: string, church: string | null | undefined, link: string) {
  const until = invite.expiresAt.toLocaleString('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  })
  const team = church ? `${church} on Steward VBS` : 'Steward VBS'
  const opening = `${inviter} invited you to join ${team} as ${ROLES[invite.role]}.`
  const lasts = invite.expiresAt.getTime() === NO_EXPIRY.getTime() ? '' : ` until ${until} UTC, and`
  const closing = `This link works${lasts} only for this email address. If you did not expect this, you can ignore it.`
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
export async function deliverInvitation(invite: Invite, inviter: string, wait = 0) {
  const church = await churchFor(invite.orgId)
  const inviteUrl = `${church.base ?? ''}/auth/register?token=${invite.token}`
  if (!church.base) {
    logger.error('No invitation was emailed: set NEXTAUTH_URL to the address people use for this site')
    return { delivery: 'no-address' as Delivery, inviteUrl }
  }
  if (!isEmailSetUp()) return { delivery: 'not-set-up' as Delivery, inviteUrl }
  if (wait) return { delivery: 'limited' as Delivery, inviteUrl }

  try {
    await sendMail(compose(invite, inviter, church.name, inviteUrl))
    return { delivery: 'sent' as Delivery, inviteUrl }
  } catch (error) {
    logger.error(mailErrorFields(error), 'Failed to send the invitation email')
    return { delivery: 'failed' as Delivery, inviteUrl }
  }
}
