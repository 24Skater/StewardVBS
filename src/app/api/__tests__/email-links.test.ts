import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSmtp, decodeMail } from '@/lib/__tests__/helpers/fake-smtp'

const { log, later, church, limit, orgRow } = vi.hoisted(() => ({
  orgRow: vi.fn(),
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  later: [] as (() => Promise<unknown>)[],
  church: { slug: 'grace' },
  limit: vi.fn(),
}))

vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (work: () => Promise<unknown>) => void later.push(work),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: limit, getClientIdentifier: () => '10.1.1.1' }))

vi.mock('@/lib/logger', () => ({ logger: log }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    org: { findUnique: orgRow },
    user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1' }) },
    passwordResetToken: { updateMany: vi.fn(), create: vi.fn() },
  },
}))

vi.mock('@/lib/org-resolve', () => ({ currentOrg: async () => ({ orgId: 'o1', slug: church.slug }) }))

import { POST as forgotPassword } from '@/app/api/auth/forgot-password/route'
import { sendMagicLink, redirectTarget } from '@/lib/magic-link'
import { prisma } from '@/lib/prisma'
import nodemailer from 'nodemailer'

const EMAIL = 'ada@example.org'
const LINK = 'http://localhost:3000/api/auth/callback/email?token=s3cret'
const logged = () => JSON.stringify([log.info.mock.calls, log.warn.mock.calls, log.error.mock.calls])
let server: Awaited<ReturnType<typeof fakeSmtp>> | undefined

async function useServer(mode: 'accept' | 'reject') {
  server = await fakeSmtp(mode)
  vi.stubEnv('EMAIL_SERVER_HOST', '127.0.0.1')
  vi.stubEnv('EMAIL_SERVER_PORT', String(server.port))
}

/** Posts the request, then does the work the route leaves for after its answer. */
async function askForReset(headers: Record<string, string> = {}, email = EMAIL) {
  const request = new Request('http://localhost/x', { method: 'POST', headers, body: JSON.stringify({ email }) })
  const response = await forgotPassword(request)
  for (const work of later.splice(0)) await work()
  return response
}

beforeEach(() => {
  vi.clearAllMocks()
  limit.mockResolvedValue({ success: true })
  later.length = 0
  vi.stubEnv('PLATFORM_ROOT_DOMAIN', '')
  vi.stubEnv('AUTH_URL', '')
  vi.stubEnv('NEXTAUTH_URL', 'http://localhost:3000')
  vi.stubEnv('EMAIL_SERVER', '')
  vi.stubEnv('EMAIL_SERVER_USER', '')
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  await server?.close()
  server = undefined
})

describe('the church in both emails', () => {
  const settings = { siteName: 'Grace VBS', primaryColor: '#1D4ED8', logoUrl: null }
  beforeEach(() => useServer('accept'))
  const mailFor = async (send: () => Promise<unknown>) => {
    await send()
    return decodeMail(server!.messages[0])
  }

  it.each([
    ['a sign-in link', () => sendMagicLink(EMAIL, LINK), 'Sign in to Grace VBS'],
    ['a password reset', () => askForReset(), 'Reset your Grace VBS password'],
  ])('%s carries its name and colour', async (_name, send, subject) => {
    orgRow.mockResolvedValue({ settings })
    const mail = await mailFor(send)
    expect(orgRow).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'o1' } }))
    expect(mail).toContain(`Subject: ${subject}`)
    expect(mail).toContain('background:#1D4ED8')
    expect(mail).not.toContain('Steward VBS')
  })

  it('a sign-in link still says which address it opens', async () => {
    orgRow.mockResolvedValue({ settings })
    expect(await mailFor(() => sendMagicLink(EMAIL, LINK))).toContain('sign in to localhost:3000')
  })

  it('both still go out when the branding cannot be read', async () => {
    orgRow.mockRejectedValue(new Error('database away'))
    expect(await mailFor(() => sendMagicLink(EMAIL, LINK))).toContain('Subject: Sign in to Steward VBS')
    expect(log.warn).toHaveBeenCalled()
  })
})

describe('password reset', () => {
  it('sends the link through the configured server', async () => {
    await useServer('accept')
    await askForReset()
    expect(decodeMail(server!.messages[0])).toContain('/auth/reset-password/')
  })

  it.each([
    ['example.test', 'https://grace-stewardvbs.app.example.test'],
    ['', 'https://vbs.church.org'],
  ])('links to the church\'s own address with PLATFORM_ROOT_DOMAIN "%s"', async (root, address) => {
    vi.stubEnv('PLATFORM_ROOT_DOMAIN', root)
    vi.stubEnv('NEXTAUTH_URL', 'https://vbs.church.org/')
    await useServer('accept')
    await askForReset()
    expect(decodeMail(server!.messages[0])).toContain(`${address}/auth/reset-password/`)
  })

  it('answers the same when sending fails, and logs why without the address or link', async () => {
    await useServer('reject')
    const response = await askForReset()

    expect(response.status).toBe(200)
    expect(log.error).toHaveBeenCalled()
    expect(logged()).not.toContain(EMAIL)
    expect(logged()).not.toContain('reset-password/')
  })
})

describe('magic link', () => {
  it('is emailed, and neither address nor link is logged', async () => {
    await useServer('accept')
    await sendMagicLink(EMAIL, LINK)
    expect(decodeMail(server!.messages[0])).toContain('token=s3cret')
    expect(logged()).not.toContain('s3cret')
    expect(logged()).not.toContain(EMAIL)
  })

  it('fails out loud when sending fails, and never logs the link', async () => {
    await useServer('reject')
    await expect(sendMagicLink(EMAIL, LINK)).rejects.toThrow()
    expect(log.error).toHaveBeenCalled()
    expect(logged()).not.toContain('s3cret')
    expect(logged()).not.toContain(EMAIL)
  })

  it.each(['', 'smtp.example.com'])('is logged in development with host "%s"', async (host) => {
    vi.stubEnv('EMAIL_SERVER_HOST', host)
    await sendMagicLink(EMAIL, LINK)
    expect(logged()).toContain('s3cret')
  })

  it('is not logged in production when there is another way in', async () => {
    vi.stubEnv('EMAIL_SERVER_HOST', '')
    vi.stubEnv('NODE_ENV', 'production')
    await expect(sendMagicLink(EMAIL, LINK)).rejects.toThrow()
    expect(logged()).not.toContain('s3cret')
  })

  it('is still logged in production when it is the only way in', async () => {
    vi.stubEnv('EMAIL_SERVER_HOST', '')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false')
    for (const name of ['AUTH0_ISSUER', 'GOOGLE_CLIENT_ID', 'AZURE_AD_CLIENT_ID']) vi.stubEnv(name, '')
    await sendMagicLink(EMAIL, LINK)
    expect(logged()).toContain('s3cret')
  })
})

describe('magic link through EMAIL_SERVER', () => {
  it.each(['smtp.example.com', ''])('is sent there with EMAIL_SERVER_HOST "%s"', async (host) => {
    server = await fakeSmtp()
    vi.stubEnv('EMAIL_SERVER', `smtp://127.0.0.1:${server.port}`)
    vi.stubEnv('EMAIL_SERVER_HOST', host)

    await sendMagicLink(EMAIL, LINK)

    expect(decodeMail(server.messages[0])).toContain('token=s3cret')
    expect(logged()).not.toContain('s3cret')
  })

  it('wins over EMAIL_SERVER_HOST', async () => {
    await useServer('reject')
    const other = await fakeSmtp()
    vi.stubEnv('EMAIL_SERVER', `smtp://127.0.0.1:${other.port}`)

    await sendMagicLink(EMAIL, LINK)

    expect(other.messages).toHaveLength(1)
    await other.close()
  })
})

describe('a public relay with no user name', () => {
  function watchTransport() {
    vi.stubEnv('EMAIL_SERVER_HOST', 'relay.church.org')
    return vi
      .spyOn(nodemailer, 'createTransport')
      .mockReturnValue({ sendMail: vi.fn() } as never)
  }

  it('must offer TLS for a sign-in link', async () => {
    const transport = watchTransport()
    await sendMagicLink(EMAIL, LINK)
    expect(transport).toHaveBeenCalledWith(expect.objectContaining({ requireTLS: true }))
  })

  it('still carries password resets without it, as it always has', async () => {
    const transport = watchTransport()
    await askForReset()
    expect(transport).toHaveBeenCalledWith(expect.objectContaining({ requireTLS: false }))
  })
})

describe('with passwords off and no mail server, in production', () => {
  const PROVIDERS = [
    'AUTH0_ISSUER', 'AUTH0_CLIENT_ID', 'AUTH0_CLIENT_SECRET',
    'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'AZURE_AD_CLIENT_ID', 'AZURE_AD_CLIENT_SECRET',
  ]

  function onlyProvider(set: Record<string, string>) {
    vi.stubEnv('EMAIL_SERVER_HOST', '')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false')
    for (const name of PROVIDERS) vi.stubEnv(name, set[name] ?? '')
  }

  it.each([
    ['SSO', { AUTH0_ISSUER: 'https://id.church.org', AUTH0_CLIENT_ID: 'i', AUTH0_CLIENT_SECRET: 's' }],
    ['Google', { GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }],
    ['Microsoft', { AZURE_AD_CLIENT_ID: 'i', AZURE_AD_CLIENT_SECRET: 's' }],
  ])('keeps the link out of the log when %s is a way in', async (_name, set) => {
    onlyProvider(set)
    await expect(sendMagicLink(EMAIL, LINK)).rejects.toThrow()
    expect(logged()).not.toContain('s3cret')
  })

  it.each(['GOOGLE_CLIENT_ID', 'AZURE_AD_CLIENT_ID'])(
    'logs it when only %s is set, since that provider is not offered',
    async (name) => {
      onlyProvider({ [name]: 'i' })
      await sendMagicLink(EMAIL, LINK)
      expect(logged()).toContain('s3cret')
    },
  )

  it('fails only after Auth.js has had time to attach its handler', async () => {
    onlyProvider({ GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' })
    vi.useFakeTimers()
    let failed = false
    const sending = sendMagicLink(EMAIL, LINK).catch(() => { failed = true })

    await vi.advanceTimersByTimeAsync(50)
    expect(failed).toBe(false)
    await vi.advanceTimersByTimeAsync(60)
    await sending
    expect(failed).toBe(true)
  })
})

const HOSTED = 'https://grace-stewardvbs.app.example.test'
const MAIN_LINK =
  'https://app.example.test/api/auth/callback/email?callbackUrl=https%3A%2F%2Fapp.example.test%2Fdashboard&token=s3cret&email=ada%40example.org'

function hosted() {
  vi.stubEnv('PLATFORM_ROOT_DOMAIN', 'example.test')
  vi.stubEnv('NEXTAUTH_URL', 'https://app.example.test')
}

describe('a hosted church', () => {
  it('gets its sign-in link, and the way back, at its own address', async () => {
    hosted()
    await useServer('accept')
    await sendMagicLink(EMAIL, MAIN_LINK)

    const mail = decodeMail(server!.messages[0])
    expect(mail).toContain(`${HOSTED}/api/auth/callback/email?callbackUrl=${encodeURIComponent(`${HOSTED}/dashboard`)}&token=s3cret`)
    expect(mail).not.toContain('//app.example.test')
  })

  it.each([
    [`${HOSTED}/dashboard`, `${HOSTED}/dashboard`],
    ['https://app.example.test/x', 'https://app.example.test/x'],
    ['https://app.example.test', HOSTED],
    ['/dashboard', `${HOSTED}/dashboard`],
    ['//evil.test/x', `${HOSTED}//evil.test/x`],
    ['https://evil.test/x', HOSTED],
    ['https:\\\\evil.test', HOSTED],
    ['https://grace-stewardvbs.app.example.test.evil.test/', HOSTED],
    ['https://other-stewardvbs.app.example.test/', HOSTED],
    ['http://grace-stewardvbs.app.example.test/', HOSTED],
    ['javascript:alert(1)', HOSTED],
    ['not a url', HOSTED],
  ])('is sent from %s to %s', async (url, target) => {
    hosted()
    await expect(redirectTarget({ url, baseUrl: 'https://app.example.test' })).resolves.toBe(target)
  })
})

describe('a hosted church tried out over plain http', () => {
  it('may be returned to, as the main address is http too', async () => {
    hosted()
    const url = 'http://grace-stewardvbs.app.example.test/dashboard'
    await expect(redirectTarget({ url, baseUrl: 'http://app.example.test' })).resolves.toBe(url)
  })
})

describe('with no address configured, in production', () => {
  function unconfigured() {
    vi.stubEnv('NEXTAUTH_URL', '')
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '')
    vi.stubEnv('NODE_ENV', 'production')
  }

  it('emails no sign-in link, and says what to set', async () => {
    unconfigured()
    await useServer('accept')
    await expect(sendMagicLink(EMAIL, LINK)).rejects.toThrow()

    expect(server!.messages).toHaveLength(0)
    expect(JSON.stringify(log.error.mock.calls)).toContain('NEXTAUTH_URL')
    expect(logged()).not.toContain('s3cret')
  })

  it('emails no reset link, keeps the old ones, and answers the same for anybody', async () => {
    unconfigured()
    await useServer('accept')
    const known = await askForReset()
    const unknown = await askForReset({}, 'nobody@example.org')

    expect([known.status, unknown.status]).toEqual([503, 503])
    expect(await known.json()).toEqual(await unknown.json())
    expect(server!.messages).toHaveLength(0)
    expect(prisma.user.findUnique).not.toHaveBeenCalled()
    expect(JSON.stringify(log.error.mock.calls)).toContain('NEXTAUTH_URL')
  })

  it('still sends a hosted church its own address', async () => {
    unconfigured()
    vi.stubEnv('PLATFORM_ROOT_DOMAIN', 'example.test')
    await useServer('accept')
    await sendMagicLink(EMAIL, 'http://0.0.0.0:3000/api/auth/callback/email?token=s3cret')
    expect(decodeMail(server!.messages[0])).toContain(`${HOSTED}/api/auth/callback/email?token=s3cret`)
  })
})

describe('asking for a reset', () => {
  it('ignores the headers a request brings', async () => {
    await useServer('accept')
    await askForReset({ host: 'evil.test', 'x-forwarded-host': 'evil.test', 'x-forwarded-proto': 'https' })
    const mail = decodeMail(server!.messages[0])
    expect(mail).toContain('http://localhost:3000/auth/reset-password/')
    expect(mail).not.toContain('evil.test')
  })

  it('answers before it looks anybody up', async () => {
    const request = new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ email: EMAIL }) })
    const response = await forgotPassword(request)

    expect(response.status).toBe(200)
    expect(prisma.user.findUnique).not.toHaveBeenCalled()
    expect(later).toHaveLength(1)
  })

  it('is limited per client, whether or not the account exists', async () => {
    limit.mockImplementation(async (asked: string) => ({ success: asked !== 'reset-client:10.1.1.1' }))
    const response = await askForReset()

    expect(response.status).toBe(429)
    expect(prisma.user.findUnique).not.toHaveBeenCalled()
  })

  it('over the limit for one address, answers as usual, sends nothing and leaves earlier links', async () => {
    limit.mockImplementation(async (asked: string) => ({ success: asked !== 'reset-mail:ada@example.org' }))
    const response = await askForReset({}, 'Ada@Example.org')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(await (await askForReset({}, 'nobody@example.org')).json())
    // Once for the other address; never for the limited one.
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1)
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'nobody@example.org' } })
  })

  it('still works when the limiter has no Redis', async () => {
    limit.mockRejectedValue(new Error('Redis is required in production'))
    await useServer('accept')
    expect((await askForReset()).status).toBe(200)
    expect(server!.messages).toHaveLength(1)
  })
})

