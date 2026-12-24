import { after, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import crypto from 'crypto'
import { logger } from '@/lib/logger'
import { mailErrorFields, sendMail } from '@/lib/mail'
import { currentOrg } from '@/lib/org-resolve'
import { linkBase } from '@/lib/platform-domain'
import { getClientIdentifier } from '@/lib/rate-limit'
import { withinLimit } from '@/lib/soft-limit'

const schema = z.object({ email: z.string().email() })

const ONE_HOUR_MS = 60 * 60 * 1000
const WINDOW_MS = 15 * 60 * 1000
const PER_ADDRESS = { windowMs: WINDOW_MS, maxRequests: 3 }
const PER_CLIENT = { windowMs: WINDOW_MS, maxRequests: 10 }

const SUCCESS_RESPONSE = { message: 'If that email is registered, you will receive a reset link.' }
const NO_ADDRESS = 'This site cannot email reset links yet. Ask your administrator to set its address.'
const TOO_MANY = 'Too many reset requests. Wait 15 minutes, then try again.'

async function sendResetLink(email: string, base: string): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) return

    // Invalidate any existing unused tokens
    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    })

    const token = crypto.randomBytes(32).toString('hex')
    await prisma.passwordResetToken.create({
      data: { userId: user.id, token, expiresAt: new Date(Date.now() + ONE_HOUR_MS) },
    })

    const resetUrl = `${base}/auth/reset-password/${token}`
    await sendMail({
      to: email,
      subject: 'Reset your Steward VBS password',
      text: `Click this link to reset your password (expires in 1 hour):\n\n${resetUrl}\n\nIf you did not request this, ignore this email.`,
      html: `<p>Click this link to reset your password (expires in 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you did not request this, ignore this email.</p>`,
    })
  } catch (error) {
    // The answer has already gone, so the log is where a failure shows up.
    logger.error(mailErrorFields(error), 'Password reset failed')
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const parsed = schema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json(SUCCESS_RESPONSE)
    }

    const email = parsed.data.email.toLowerCase()
    if (!(await withinLimit(`reset-client:${getClientIdentifier(request)}`, PER_CLIENT))) {
      return NextResponse.json({ error: TOO_MANY }, { status: 429 })
    }

    const base = linkBase((await currentOrg())?.slug)
    if (!base) {
      logger.error('No reset link was sent: set NEXTAUTH_URL to the address people use for this site')
      return NextResponse.json({ error: NO_ADDRESS }, { status: 503 })
    }

    // Over the limit for one address answers the same and leaves the earlier links working: a
    // stranger asking again and again must not be able to tell, or to cancel somebody's link.
    // After the answer, so its timing says nothing about whether the account exists.
    if (await withinLimit(`reset-mail:${email}`, PER_ADDRESS)) after(() => sendResetLink(email, base))
    return NextResponse.json(SUCCESS_RESPONSE)
  } catch (error) {
    logger.error(mailErrorFields(error), 'Password reset failed')
    return NextResponse.json(SUCCESS_RESPONSE)
  }
}
