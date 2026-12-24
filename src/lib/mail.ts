import 'server-only'
import { isIP } from 'node:net'
import nodemailer from 'nodemailer'

const TIMEOUT_MS = 10_000
const TIMEOUTS = {
  connectionTimeout: TIMEOUT_MS,
  greetingTimeout: TIMEOUT_MS,
  socketTimeout: TIMEOUT_MS,
  dnsTimeout: TIMEOUT_MS,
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

export function smtpOptions(env: Env = process.env) {
  const host = env.EMAIL_SERVER_HOST?.trim() || 'localhost'
  const port = Number(env.EMAIL_SERVER_PORT) || 587
  const secure = port === 465 || (env.EMAIL_SERVER_SECURE === 'true' && !STARTTLS_PORTS.includes(port))
  const user = env.EMAIL_SERVER_USER
  return {
    host,
    port,
    secure,
    requireTLS: !secure && !!user && !isLocalRelay(host),
    ...(user ? { auth: { user, pass: env.EMAIL_SERVER_PASSWORD } } : {}),
    ...TIMEOUTS,
  }
}

interface Mail {
  to: string
  subject: string
  text: string
  html?: string
}

/** `serverUrl` is for the sign-in link's older `EMAIL_SERVER` setting. */
export async function sendMail(mail: Mail, serverUrl?: string): Promise<void> {
  const transport = nodemailer.createTransport(
    serverUrl ? { url: serverUrl, ...TIMEOUTS } : smtpOptions(),
  )
  await transport.sendMail({ from: process.env.EMAIL_FROM || 'noreply@example.com', ...mail })
}

/** What is safe to log about a failure: server replies and messages can quote addresses. */
export function mailErrorFields(error: unknown) {
  const { name, code, command, responseCode } = (error ?? {}) as Record<string, unknown>
  return { name, code, command, responseCode }
}
