import { describe, it, expect, afterEach, vi } from 'vitest'
import { isEmailSetUp, sendMail, smtpOptions, signInUrl, mailErrorFields } from '../mail'
// nodemailer's own url reader, to prove the settings arrive.
import shared from 'nodemailer/lib/shared'
import { fakeSmtp } from './helpers/fake-smtp'

const message = { to: 'ada@example.org', subject: 'Hello', text: 'Hi' }
let server: Awaited<ReturnType<typeof fakeSmtp>> | undefined

function useServer(port: number, user?: string) {
  vi.stubEnv('EMAIL_SERVER_HOST', '127.0.0.1')
  vi.stubEnv('EMAIL_SERVER_PORT', String(port))
  vi.stubEnv('EMAIL_SERVER_USER', user ?? '')
  vi.stubEnv('EMAIL_SERVER_PASSWORD', user ? 'secret' : '')
  vi.stubEnv('EMAIL_SERVER_SECURE', 'false')
}

afterEach(async () => {
  vi.unstubAllEnvs()
  await server?.close()
  server = undefined
})

describe('isEmailSetUp', () => {
  it('is false with no host, or the .env.example placeholder', () => {
    expect(isEmailSetUp({})).toBe(false)
    expect(isEmailSetUp({ EMAIL_SERVER_HOST: '' })).toBe(false)
    expect(isEmailSetUp({ EMAIL_SERVER_HOST: 'smtp.example.com' })).toBe(false)
    expect(isEmailSetUp({ EMAIL_SERVER_HOST: 'smtp.church.org' })).toBe(true)
  })
})

describe('smtpOptions', () => {
  const env = (extra: Record<string, string>) =>
    smtpOptions({ EMAIL_SERVER_HOST: 'smtp.church.org', EMAIL_SERVER_USER: 'u', ...extra })

  it('requires TLS when a user name is sent to a public server', () => {
    expect(env({})).toMatchObject({ port: 587, secure: false, requireTLS: true })
  })

  it('uses TLS from the start on port 465, whatever EMAIL_SERVER_SECURE says', () => {
    expect(env({ EMAIL_SERVER_PORT: '465' })).toMatchObject({ secure: true, requireTLS: false })
  })

  it('honours EMAIL_SERVER_SECURE on another port', () => {
    expect(env({ EMAIL_SERVER_PORT: '2465', EMAIL_SERVER_SECURE: 'true' })).toMatchObject({ secure: true })
  })

  it('keeps STARTTLS on 587 when EMAIL_SERVER_SECURE is set there', () => {
    expect(env({ EMAIL_SERVER_SECURE: 'true' })).toMatchObject({ secure: false, requireTLS: true })
  })

  it.each(['127.0.0.1', 'mailpit', '192.168.1.5', '10.0.0.2', '172.20.0.3', 'mail.local'])(
    'does not require TLS of the relay at %s',
    (host) => {
      expect(env({ EMAIL_SERVER_HOST: host })).toMatchObject({ requireTLS: false })
    },
  )

  it.each(['10.example.org', '172.32.0.1', '8.8.8.8'])('requires it of %s', (host) => {
    expect(env({ EMAIL_SERVER_HOST: host })).toMatchObject({ requireTLS: true })
  })

  it('sends no credentials and requires no TLS without a user name', () => {
    const options = env({ EMAIL_SERVER_USER: '' })
    expect(options).not.toHaveProperty('auth')
    expect(options.requireTLS).toBe(false)
  })

  it('gives up after about ten seconds, and falls back to 587 for an empty port', () => {
    expect(env({ EMAIL_SERVER_PORT: '' })).toMatchObject({
      port: 587, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 30_000,
    })
  })

  it('requires TLS for a sign-in link to a public relay, user name or not', () => {
    const relay = { EMAIL_SERVER_HOST: 'smtp.church.org' }
    expect(smtpOptions(relay).requireTLS).toBe(false)
    expect(smtpOptions(relay, true).requireTLS).toBe(true)
    expect(smtpOptions({ EMAIL_SERVER_HOST: 'mailpit' }, true).requireTLS).toBe(false)
  })
})

describe('the EMAIL_SERVER url', () => {
  const read = (url: string) => shared.parseConnectionUrl(signInUrl(url))

  it('carries the time limits where nodemailer reads them', () => {
    expect(read('smtp://u:p@smtp.church.org:587')).toMatchObject({
      host: 'smtp.church.org', port: 587, auth: { user: 'u', pass: 'p' },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 30_000, dnsTimeout: 10_000,
    })
  })

  it('requires TLS of a public relay and not of a local one', () => {
    expect(read('smtp://smtp.church.org').requireTLS).toBe(true)
    expect(read('smtp://127.0.0.1:1025').requireTLS).toBeUndefined()
    expect(read('smtp://[::1]:1025').requireTLS).toBeUndefined()
  })

  it('leaves what the operator wrote', () => {
    expect(read('smtp://smtp.church.org?requireTLS=false&socketTimeout=5')).toMatchObject({
      requireTLS: false, socketTimeout: 5, greetingTimeout: 10_000,
    })
  })

  it('gives up on a server that never answers', { timeout: 15_000 }, async () => {
    server = await fakeSmtp('silent')
    await expect(sendMail(message, { url: `smtp://127.0.0.1:${server.port}` })).rejects.toThrow()
  })
})

describe('sendMail', () => {
  it('delivers with the configured sender and no AUTH when there is no user', async () => {
    server = await fakeSmtp()
    useServer(server.port)
    vi.stubEnv('EMAIL_FROM', 'VBS <vbs@church.org>')

    await sendMail(message)

    expect(server.commands.some((c) => c.startsWith('AUTH'))).toBe(false)
    expect(server.messages[0]).toContain('From: VBS <vbs@church.org>')
  })

  it('signs in when there is a user name', async () => {
    server = await fakeSmtp()
    useServer(server.port, 'vbs')
    await sendMail(message)
    expect(server.commands.some((c) => c.startsWith('AUTH'))).toBe(true)
  })

  it('fails on a refusal, and what it offers for the log holds no address', async () => {
    server = await fakeSmtp('reject')
    useServer(server.port)
    const error = await sendMail(message).catch((e) => e)
    expect(error).toBeInstanceOf(Error)
    expect(mailErrorFields(error)).toMatchObject({ responseCode: 550 })
    expect(JSON.stringify(mailErrorFields(error))).not.toContain('ada@')
  })

  it('gives up on a server that never answers', { timeout: 20_000 }, async () => {
    server = await fakeSmtp('silent')
    useServer(server.port)
    await expect(sendMail(message)).rejects.toThrow()
  })
})
