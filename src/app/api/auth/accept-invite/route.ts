import bcrypt from 'bcryptjs'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auditLog } from '@/lib/audit-log'
import { isAccountLocked, recordLoginAttempt } from '@/lib/auth-lockout'
import { validateInvitation } from '@/lib/invitations'
import { joinChurch } from '@/lib/join-church'
import { logger } from '@/lib/logger'
import { mailErrorFields } from '@/lib/mail'
import { currentOrgId } from '@/lib/org-resolve'
import { prisma } from '@/lib/prisma'
import { getClientIdentifier } from '@/lib/rate-limit'
import { withinLimit } from '@/lib/soft-limit'
import { isLocalPasswordLoginAllowed } from '@/lib/sso'

const schema = z.object({ token: z.string().min(1), password: z.string().min(1) })

const PER_CLIENT = { windowMs: 15 * 60 * 1000, maxRequests: 10 }
const TRY_LATER = 'Too many attempts. Wait 15 minutes, then try again.'

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status })

const GONE = 'This invitation was used, cancelled or has expired. Ask for a new one.'
/** A real hash of nothing anybody knows: no account takes as long as a wrong password. */
const NOBODY = '$2a$12$gAg.qEhiUzd5gIowyY79cuS66ewxd0OaA29HKnxGmCkxnk8ftFtwu'

/** The account, only if the password is its own. Failures count towards the sign-in lockout. */
async function ownerOf(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } })
  const matches = await bcrypt.compare(password, user?.password ?? NOBODY)
  const proved = Boolean(user?.password) && matches
  await recordLoginAttempt(email, proved)
  return proved ? user : null
}

/**
 * Joins an account that already exists to the church that invited it. The
 * invitation alone is not enough: whoever sent it can read its link.
 */
export async function POST(request: Request) {
  try {
    if (!isLocalPasswordLoginAllowed()) {
      return refuse('Password sign-in is turned off here. Sign in another way to accept.', 403)
    }
    if (!(await withinLimit(`accept-invite:${getClientIdentifier(request)}`, PER_CLIENT))) {
      return refuse(TRY_LATER, 429)
    }
    const parsed = schema.safeParse(await request.json())
    if (!parsed.success) return refuse('Enter your password.', 400)

    if (!(await currentOrgId())) return refuse('There is no church at this address.', 400)
    const invitation = await validateInvitation(parsed.data.token)
    if (!invitation) return refuse(GONE, 400)
    if (await isAccountLocked(invitation.email)) return refuse(TRY_LATER, 429)

    const user = await ownerOf(invitation.email, parsed.data.password)
    if (!user) return refuse('That password does not match an account for this email address.', 401)

    if (!(await joinChurch(user.id, invitation))) return refuse(GONE, 400)
    await auditLog({
      userId: user.id,
      action: 'SESSION_CREATED',
      resourceType: 'User',
      resourceId: user.id,
      details: { method: 'invitation_accepted', role: invitation.role, invitedBy: invitation.invitedBy },
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error(mailErrorFields(error), 'Accepting an invitation failed')
    return refuse('We could not accept the invitation. Try again.', 500)
  }
}
