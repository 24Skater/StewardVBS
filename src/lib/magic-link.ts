import 'server-only'
import { logger } from './logger'
import { isEmailSetUp, mailErrorFields, sendMail } from './mail'
import { isLocalPasswordLoginAllowed, ssoConfig } from './sso'

/** Whether somebody can get in without this link: the providers auth-config.ts registers. */
function hasOtherWayIn(): boolean {
  return Boolean(
    isLocalPasswordLoginAllowed() ||
      ssoConfig() ||
      (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) ||
      (process.env.AZURE_AD_CLIENT_ID && process.env.AZURE_AD_CLIENT_SECRET),
  )
}

/**
 * Auth.js starts the send, then hashes the token before it attaches a handler,
 * so a failure that is instant is reported by Node as unhandled. Wait first.
 */
async function fail(message: string): Promise<never> {
  await new Promise((resolve) => setTimeout(resolve, 100))
  throw new Error(message)
}

/**
 * Emails a sign-in link. With no mail server the link goes to the log in
 * development, and in production only when the log is the sole way in.
 * Throws when nothing was delivered, so nobody is told to check their email.
 */
export async function sendMagicLink(identifier: string, url: string): Promise<void> {
  if (!process.env.EMAIL_SERVER && !isEmailSetUp()) {
    if (process.env.NODE_ENV !== 'production' || !hasOtherWayIn()) {
      logger.info({ identifier, url }, 'DEVELOPMENT MODE - Magic Link')
      return
    }
    logger.warn('No sign-in link was sent: email is not set up (EMAIL_SERVER_HOST)')
    return fail('Email is not set up')
  }

  const { host } = new URL(url)
  try {
    await sendMail(
      {
        to: identifier,
        subject: `Sign in to ${host}`,
        text: `Sign in to ${host}\n\n${url}\n\n`,
        html: `<p>Sign in to ${host}</p><p><a href="${url}">${url}</a></p>`,
      },
      { url: process.env.EMAIL_SERVER },
    )
  } catch (error) {
    logger.error(mailErrorFields(error), 'Failed to send the sign-in email')
    return fail('Failed to send the sign-in email')
  }
}
