import 'server-only'
import { churchTheme, VBS_COLOUR, themeFor } from './brand-colour'
import { logger } from './logger'
import { pictureIn } from './logo'
import type { Mail } from './mail'
import { prisma } from './prisma'
import { escapeHtml } from './xss-protection'

export interface MailBrand {
  siteName: string
  primaryColor: string
  logoUrl: string | null
}

const PLAIN: MailBrand = { siteName: 'Steward VBS', primaryColor: VBS_COLOUR, logoUrl: null }

/** A church's name, colour and logo. An email is never held up for want of them. */
export async function mailBrand(orgId: string | undefined): Promise<MailBrand> {
  if (!orgId) return PLAIN
  try {
    const org = await prisma.org.findUnique({
      where: { id: orgId },
      select: { settings: { select: { siteName: true, primaryColor: true, logoUrl: true } } },
    })
    return org?.settings ?? PLAIN
  } catch (error) {
    logger.warn({ err: error }, 'Sending an email without the church branding')
    return PLAIN
  }
}

interface Letter {
  to: string
  subject: string
  opening: string
  /** The one thing to do. */
  action: string
  link: string
  closing: string
}

const LOGO_ID = 'logo@stewardvbs'
const FONT = 'font-family:Arial,Helvetica,sans-serif'

/** Mail programs ignore style sheets and theme variables, so every colour is written out. */
function page(brand: MailBrand, { opening, action, link, closing }: Letter, hasLogo: boolean): string {
  const theme = { ...themeFor(VBS_COLOUR), ...churchTheme(brand.primaryColor) }
  const [background, words] = [theme['--st-primary'], theme['--st-primaryFg']]
  const url = escapeHtml(link)
  const logo = hasLogo
    ? `<img src="cid:${LOGO_ID}" alt="" height="56" style="display:block;max-width:100%;max-height:56px;width:auto;height:auto;margin:0 0 12px">`
    : ''
  return `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px 12px;background:#f6f6f4;${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-top:6px solid ${background}">
<tr><td style="padding:28px;${FONT};font-size:16px;line-height:1.5;color:#1f2933">
${logo}<p style="margin:0 0 20px;font-size:20px;font-weight:bold">${escapeHtml(brand.siteName)}</p>
<p style="margin:0 0 24px">${escapeHtml(opening)}</p>
<p style="margin:0 0 24px"><a href="${url}" style="display:inline-block;padding:12px 24px;border-radius:6px;background:${background};color:${words};font-weight:bold;text-decoration:none">${escapeHtml(action)}</a></p>
<p style="margin:0 0 24px;font-size:14px;word-break:break-all">Or copy this address into your browser:<br>${url}</p>
<p style="margin:0;font-size:14px;color:#52606d">${escapeHtml(closing)}</p>
</td></tr></table>
</td></tr></table>
</body></html>`
}

/**
 * One of our emails in a church's name, colour and logo. The logo travels inside
 * the message: many installs cannot be reached from outside their own network.
 */
export function churchMail(brand: MailBrand, letter: Letter): Mail {
  const { to, subject, opening, action, link, closing } = letter
  const logo = brand.logoUrl ? pictureIn(brand.logoUrl) : null
  return {
    to,
    subject,
    text: `${brand.siteName}\n\n${opening}\n\n${action}:\n${link}\n\n${closing}\n`,
    html: page(brand, letter, !!logo),
    ...(logo && {
      attachments: [
        {
          filename: `logo.${logo.type.split('/')[1]}`,
          content: Buffer.from(logo.base64, 'base64'),
          contentType: logo.type,
          contentDisposition: 'inline' as const,
          cid: LOGO_ID,
        },
      ],
    }),
  }
}
