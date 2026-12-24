import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSmtp, decodeMail } from '@/lib/__tests__/helpers/fake-smtp'

const { log } = vi.hoisted(() => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

vi.mock('@/lib/logger', () => ({ logger: log }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1' }) },
    passwordResetToken: { updateMany: vi.fn(), create: vi.fn() },
  },
}))

vi.mock('@/lib/org-resolve', () => ({ currentOrg: async () => ({ orgId: 'o1', slug: 'grace' }) }))

import { POST as forgotPassword } from '@/app/api/auth/forgot-password/route'
import { sendMagicLink } from '@/lib/magic-link'

const EMAIL = 'ada@example.org'
const LINK = 'http://localhost:3000/api/auth/callback/email?token=s3cret'
const logged = () => JSON.stringify([log.info.mock.calls, log.warn.mock.calls, log.error.mock.calls])
let server: Awaited<ReturnType<typeof fakeSmtp>> | undefined

async function useServer(mode: 'accept' | 'reject') {
  server = await fakeSmtp(mode)
  vi.stubEnv('EMAIL_SERVER_HOST', '127.0.0.1')
  vi.stubEnv('EMAIL_SERVER_PORT', String(server.port))
}

const askForReset = () =>
  forgotPassword(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ email: EMAIL }) }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('EMAIL_SERVER', '')
  vi.stubEnv('EMAIL_SERVER_USER', '')
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await server?.close()
  server = undefined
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
