import 'server-only'
import { churchMail, mailBrand } from './church-mail'
import { logger } from './logger'
import { isEmailSetUp, mailErrorFields, sendMail } from './mail'
import { isLocalPasswordLoginAllowed, ssoConfig } from './sso'
import { currentOrg } from './org-resolve'
import { churchUrl, linkBase, rootDomain, siteOrigin } from './platform-domain'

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

/** Auth.js builds the link on the main address, or on the request's own with none set. */
function moveTo(base: string, url: string): string {
  const link = new URL(url)
  const { origin } = new URL(base)
  const back = link.searchParams.get('callbackUrl')
  if (back?.startsWith(`${link.origin}/`)) {
    link.searchParams.set('callbackUrl', origin + back.slice(link.origin.length))
  }
  return origin + link.href.slice(link.origin.length)
}

/** Where Auth.js may send somebody: the main address or this church's own. */
export async function redirectTarget({ url, baseUrl }: { url: string; baseUrl: string }): Promise<string> {
  // A self-hosted install has one address, so there is no church to look up.
  const slug = rootDomain() ? (await currentOrg())?.slug : null
  // Auth.js's base is the main address, so a path (sign-out, after sign-in) means this church's.
  const own = siteOrigin(slug, baseUrl)
  if (url.startsWith('/')) return `${own ?? baseUrl}${url}`
  const church = own ?? churchUrl(slug)
  const allowed = [baseUrl, church].flatMap((address) => (address ? [new URL(address).origin] : []))
  // `baseUrl` alone is what Auth.js has when nobody said where to go.
  const asked = url !== baseUrl && URL.canParse(url) && allowed.includes(new URL(url).origin)
  return asked ? url : (own ?? baseUrl)
}

/**
 * Emails a sign-in link. With no mail server the link goes to the log in
 * development, and in production only when the log is the sole way in.
 * Throws when nothing was delivered, so nobody is told to check their email.
 */
export async function sendMagicLink(identifier: string, authUrl: string): Promise<void> {
  const church = await currentOrg()
  const base = linkBase(church?.slug)
  const url = base ? moveTo(base, authUrl) : authUrl
  if (!process.env.EMAIL_SERVER && !isEmailSetUp()) {
    if (process.env.NODE_ENV !== 'production' || !hasOtherWayIn()) {
      logger.info({ identifier, url }, 'DEVELOPMENT MODE - Magic Link')
      return
    }
    logger.warn('No sign-in link was sent: email is not set up (EMAIL_SERVER_HOST)')
    return fail('Email is not set up')
  }

  if (!base) {
    logger.error('No sign-in link was sent: set NEXTAUTH_URL to the address people use for this site')
    return fail('No site address is configured')
  }

  const { host } = new URL(url)
  const brand = await mailBrand(church?.orgId)
  try {
    await sendMail(
      churchMail(brand, {
        to: identifier,
        subject: `Sign in to ${brand.siteName}`,
        opening: `Use this link to sign in to ${host}.`,
        action: 'Sign in',
        link: url,
        closing: 'It works once, within 24 hours. If you did not ask for it, you can ignore this email.',
      }),
      { url: process.env.EMAIL_SERVER },
    )
  } catch (error) {
    logger.error(mailErrorFields(error), 'Failed to send the sign-in email')
    return fail('Failed to send the sign-in email')
  }
}
