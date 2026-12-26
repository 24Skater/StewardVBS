import 'server-only'
import { isIP } from 'node:net'
import nodemailer, { type SendMailOptions } from 'nodemailer'

const TIMEOUTS = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  // Longer: some servers scan a message before they accept it.
  socketTimeout: 30_000,
  dnsTimeout: 10_000,
}
/** The host `.env.example` ships with. A copy of that file is not a mail server. */
const PLACEHOLDER_HOST = 'smtp.example.com'
/** Ports that start in the clear and upgrade, so TLS-from-the-start cannot work on them. */
const STARTTLS_PORTS = [25, 587, 2525]
const PRIVATE_IP = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$)/

type Env = Record<string, string | undefined>

export function isEmailSetUp(env: Env = process.env): boolean {
  const host = env.EMAIL_SERVER_HOST?.trim()
  return !!host && host !== PLACEHOLDER_HOST
}

/**
 * A relay on this machine or its network. Some offer no TLS, and installs that
 * use one have always been able to send password resets through it.
 */
function isLocalRelay(host: string): boolean {
  if (isIP(host)) return PRIVATE_IP.test(host)
  return !host.includes('.') || /\.(local|lan|internal)$/i.test(host)
}

/** A sign-in link must not cross a public network in the clear, user name or not. */
export function smtpOptions(env: Env = process.env, isSignInLink = false) {
  const host = env.EMAIL_SERVER_HOST?.trim() || 'localhost'
  const port = Number(env.EMAIL_SERVER_PORT) || 587
  const secure = port === 465 || (env.EMAIL_SERVER_SECURE === 'true' && !STARTTLS_PORTS.includes(port))
  const user = env.EMAIL_SERVER_USER
  return {
    host,
    port,
    secure,
    requireTLS: !secure && (!!user || isSignInLink) && !isLocalRelay(host),
    ...(user ? { auth: { user, pass: env.EMAIL_SERVER_PASSWORD } } : {}),
    ...TIMEOUTS,
  }
}

/**
 * The older `EMAIL_SERVER` url with the same limits. They go in its query:
 * given a url, nodemailer ignores every other option. What the operator wrote
 * there stays.
 */
export function signInUrl(url: string): string {
  const [, query = ''] = url.split('?')
  const written = new URLSearchParams(query)
  const host = URL.canParse(url) ? new URL(url).hostname.replace(/^\[|\]$/g, '') : ''
  const wanted = { ...TIMEOUTS, ...(host && !isLocalRelay(host) ? { requireTLS: true } : {}) }
  const added = Object.entries(wanted)
    .filter(([key]) => !written.has(key))
    .map(([key, value]) => `${key}=${value}`)
    .join('&')
  return added ? `${url}${url.includes('?') ? '&' : '?'}${added}` : url
}

export interface Mail {
  to: string
  subject: string
  text: string
  html?: string
  attachments?: SendMailOptions['attachments']
}

/** `signIn` marks a sign-in link, and carries `EMAIL_SERVER` when that is set. */
export async function sendMail(mail: Mail, signIn?: { url?: string }): Promise<void> {
  const transport = signIn?.url
    ? nodemailer.createTransport(signInUrl(signIn.url))
    : nodemailer.createTransport(smtpOptions(process.env, !!signIn))
  await transport.sendMail({ from: process.env.EMAIL_FROM || 'noreply@example.com', ...mail })
}

/** What is safe to log about a failure: server replies and messages can quote addresses. */
export function mailErrorFields(error: unknown) {
  const { name, code, command, responseCode } = (error ?? {}) as Record<string, unknown>
  return { name, code, command, responseCode }
}
