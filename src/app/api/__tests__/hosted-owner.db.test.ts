/**
 * A hosted church's owner, from the console's call to a signed-in administrator:
 * the real routes, the real Auth.js handlers and a real database. Mail goes to a
 * server on 127.0.0.1 and the identity provider is a stub. Skipped without
 * TEST_DATABASE_URL; CI sets it.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import bcrypt from 'bcryptjs'

const { at, later, logged } = vi.hoisted(() => {
  Object.assign(process.env, {
    PLATFORM_ROOT_DOMAIN: 'example.test',
    PLATFORM_SERVICE_TOKEN: 'stw_svc_vbs_test',
    NEXTAUTH_SECRET: 'hosted-owner-test-secret',
    AUTH0_ISSUER: 'https://id.example.test',
    AUTH0_CLIENT_ID: 'vbs',
    AUTH0_CLIENT_SECRET: 'stub',
    EMAIL_SERVER_HOST: '127.0.0.1',
  })
  return { at: { slug: '' }, later: [] as Array<() => Promise<unknown>>, logged: [] as unknown[] }
})

vi.mock('@/lib/logger', () => {
  const keep = (...args: unknown[]) => void logged.push(args)
  return { logger: { debug: keep, info: keep, warn: keep, error: keep } }
})
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-steward-org-slug': at.slug }),
}))
vi.mock('next/server', async (actual) => ({
  ...(await actual<typeof import('next/server')>()),
  after: (work: () => Promise<unknown>) => void later.push(work),
}))

import { NextRequest } from 'next/server'
import { handlers } from '@/lib/auth-instance'
import { unscopedPrisma as db } from '@/lib/prisma-unscoped'
import { needsSetup } from '@/lib/setup'
import { createInvitation, validateInvitation } from '@/lib/invitations'
import { runInOrg } from '@/lib/org-context'
import { joinChurch } from '@/lib/join-church'
import { resetPlatformClient } from '@/lib/platform/entitlements'
import { POST as provision } from '@/app/api/internal/provision/route'
import { POST as setup } from '@/app/api/setup/route'
import { POST as accept } from '@/app/api/auth/accept-invite/route'
import { POST as register } from '@/app/api/auth/register/route'
import { decodeMail, fakeSmtp } from '@/lib/__tests__/helpers/fake-smtp'

const run = `t238-${Date.now()}`
const address = (name: string) => `${run}-${name}@example.org`
const orgIds: string[] = []
let smtp: Awaited<ReturnType<typeof fakeSmtp>>
let made = 0

const church = () => {
  const slug = `${run}-${++made}`
  const orgId = crypto.randomUUID()
  orgIds.push(orgId)
  return { orgId, slug, organizationName: `Church ${made}`, host: `https://${slug}-stewardvbs.app.example.test` }
}
type Church = ReturnType<typeof church>

async function signUp({ host: _, ...body }: Church, ownerEmail?: string) {
  const res = await provision(
    new NextRequest('http://localhost/api/internal/provision', {
      method: 'POST',
      headers: { authorization: 'Bearer stw_svc_vbs_test', 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, ownerEmail }),
    }),
  )
  for (const work of later.splice(0)) await work()
  return { status: res.status, body: await res.json() }
}

const roles = async (email: string) =>
  Object.fromEntries(
    (await db.membership.findMany({ where: { user: { email } } })).map((m) => [m.orgId, m.role]),
  )
const invitations = (c: Church) => db.invitation.findMany({ where: { orgId: c.orgId, usedAt: null } })
const admins = (c: Church) => db.membership.count({ where: { orgId: c.orgId, role: 'ADMIN' } })

async function existingAccount(email: string, where: Church, role: 'ADMIN' | 'STAFF', password?: string) {
  return db.user.create({
    data: {
      email,
      password: password && (await bcrypt.hash(password, 4)),
      memberships: { create: { orgId: where.orgId, role } },
    },
  })
}

const RESERVED = 'provisioning@steward.invalid'

/** An invitation from somebody who has since left, as an administrator could have sent. */
async function oldInvitation(c: Church, email: string, role: 'ADMIN' | 'STAFF' = 'ADMIN') {
  const former = await db.user.create({ data: { email: address(`former-${++made}`) } })
  const token = `${run}-old-${made}`
  await db.invitation.create({
    data: { orgId: c.orgId, email, role, token, invitedBy: former.id, expiresAt: new Date(Date.now() + 60_000) },
  })
  return token
}

async function registerWith(c: Church, email: string, inviteToken: string) {
  at.slug = c.slug
  const res = await register(
    new Request(`${c.host}/api/auth/register`, {
      method: 'POST',
      body: JSON.stringify({ email, password: 'Passw0rd-long', inviteToken }),
    }),
  )
  return res.status
}

/** A browser at one church's address. */
function browser(c: Church) {
  const jar = new Map<string, string>()
  async function send(path: string, form?: Record<string, string>) {
    at.slug = c.slug
    const headers: Record<string, string> = {
      cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
      host: new URL(c.host).host,
    }
    if (form) headers['content-type'] = 'application/x-www-form-urlencoded'
    const res = await handlers[form ? 'POST' : 'GET'](
      new NextRequest(new URL(path, c.host), {
        method: form ? 'POST' : 'GET',
        headers,
        body: form && new URLSearchParams(form).toString(),
      }),
    )
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(';')
      const cut = pair.indexOf('=')
      jar.set(pair.slice(0, cut), pair.slice(cut + 1))
    }
    return res
  }
  const csrf = async () => (await (await send('/api/auth/csrf')).json()).csrfToken as string
  return {
    send,
    csrf,
    role: async () => (await (await send('/api/auth/session')).json())?.user?.role as string | undefined,
  }
}

/** The last link mailed, which must be on this church's own address. */
function mailedLink(c: Church, path: string) {
  const text = decodeMail(smtp.messages.at(-1) ?? '')
  const link = text.match(new RegExp(`${c.host}${path}[^\\s"<]*`))?.[0]
  expect(link, `a link to ${path} at ${c.host}`).toBeDefined()
  return link!.replaceAll('&amp;', '&')
}

async function byEmailedLink(c: Church, email: string) {
  const visitor = browser(c)
  await visitor.send('/api/auth/signin/email', { email, csrfToken: await visitor.csrf() })
  await visitor.send(mailedLink(c, '/api/auth/callback/email'))
  return visitor
}

async function byStewardId(c: Church, email: string, verified = true) {
  const visitor = browser(c)
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
  const issuer = 'https://id.example.test'
  let nonce: string | null = null
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.endsWith('/.well-known/openid-configuration')) {
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        userinfo_endpoint: `${issuer}/userinfo`,
      })
    }
    if (url === `${issuer}/userinfo`) return json({ sub: email, email, email_verified: verified })
    if (url !== `${issuer}/token`) throw new Error(`Unexpected request to ${url}`)
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const now = Math.floor(Date.now() / 1000)
    const claims = { iss: issuer, aud: 'vbs', iat: now, exp: now + 300, sub: email, email, email_verified: verified, nonce }
    return json({ access_token: 'a', token_type: 'bearer', id_token: `${part({ alg: 'RS256' })}.${part(claims)}.sig` })
  })
  try {
    const start = await visitor.send('/api/auth/signin/auth0', { csrfToken: await visitor.csrf() })
    const asked = new URL(start.headers.get('location')!).searchParams
    nonce = asked.get('nonce')
    const state = asked.get('state')
    await visitor.send(`/api/auth/callback/auth0?code=c${state ? `&state=${state}` : ''}`)
  } finally {
    vi.unstubAllGlobals()
  }
  return visitor
}

describe.skipIf(!process.env.TEST_DATABASE_URL)('the owner of a hosted church', () => {
  beforeAll(async () => {
    smtp = await fakeSmtp()
    process.env.EMAIL_SERVER_PORT = String(smtp.port)
    resetPlatformClient(null)
  })

  afterAll(async () => {
    const mine = { where: { orgId: { in: orgIds } } }
    await db.auditLog.deleteMany(mine)
    await db.invitation.deleteMany(mine)
    await db.membership.deleteMany(mine)
    await db.appSettings.deleteMany(mine)
    await db.org.deleteMany({ where: { id: { in: orgIds } } })
    await db.user.deleteMany({ where: { email: { startsWith: run } } })
    await smtp.close()
    resetPlatformClient(undefined)
  })

  it('is invited as administrator there and nowhere else, without the answer or the log saying who', async () => {
    const [first, second] = [church(), church()]
    await signUp(first)
    const email = address('known')
    await existingAccount(email, first, 'ADMIN')
    logged.length = 0
    const spies = (['log', 'info', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args) => void logged.push(args)),
    )

    const known = await signUp(second, email.toUpperCase())
    const nobody = await signUp(church(), address('nobody'))
    spies.forEach((spy) => spy.mockRestore())

    expect(known).toEqual({ status: 201, body: { state: 'ready', orgId: second.orgId, created: true } })
    expect(Object.keys(nobody.body)).toEqual(Object.keys(known.body))
    expect(JSON.stringify(logged)).not.toContain(`${run}-known`)
    expect(JSON.stringify(logged)).not.toContain(`${run}-nobody`)
    expect(await invitations(second)).toMatchObject([{ email, role: 'ADMIN' }])
    expect((await invitations(second))[0].expiresAt.getUTCFullYear()).toBe(9999)
    expect(await roles(email)).toEqual({ [first.orgId]: 'ADMIN' })
    expect(await db.user.count({ where: { email: address('nobody') } })).toBe(0)
  })

  it('is mailed a link at the church’s own address that does not talk of the year 9999', async () => {
    const c = church()
    await signUp(c, address('mailed'))
    expect(mailedLink(c, '/auth/register')).toContain((await invitations(c))[0].token)
    expect(decodeMail(smtp.messages.at(-1)!)).not.toContain('9999')
  })

  it.each(['true', 'false'])(
    'gets into a second church by emailed link and keeps the first (passwords allowed: %s)',
    async (allowed) => {
      process.env.ALLOW_LOCAL_PASSWORD_LOGIN = allowed
      const [first, second] = [church(), church()]
      const email = address(`link-${allowed}`)
      await signUp(first, email)
      expect(await (await byEmailedLink(first, email)).role()).toBe('ADMIN')
      await signUp(second, email)

      expect(await (await byEmailedLink(second, email)).role()).toBe('ADMIN')

      expect(await roles(email)).toEqual({ [first.orgId]: 'ADMIN', [second.orgId]: 'ADMIN' })
      delete process.env.ALLOW_LOCAL_PASSWORD_LOGIN
    },
  )

  it.each(['true', 'false'])('gets into a second church by Steward ID (passwords allowed: %s)', async (allowed) => {
    process.env.ALLOW_LOCAL_PASSWORD_LOGIN = allowed
    const [first, second] = [church(), church()]
    const email = address(`sso-${allowed}`)
    await signUp(first, email)
    expect(await (await byStewardId(first, email)).role()).toBe('ADMIN')
    await signUp(second, email)

    expect(await (await byStewardId(second, email)).role()).toBe('ADMIN')

    expect(await roles(email)).toEqual({ [first.orgId]: 'ADMIN', [second.orgId]: 'ADMIN' })
    delete process.env.ALLOW_LOCAL_PASSWORD_LOGIN
  })

  it('is not somebody whose provider has not verified the address', async () => {
    const c = church()
    const email = address('unverified')
    await signUp(c, email)

    expect(await (await byStewardId(c, email, false)).role()).toBeUndefined()

    expect(await roles(email)).toEqual({})
    expect(await invitations(c)).toHaveLength(1)
  })

  it('with a password on the account joins only by giving it, and keeps it', async () => {
    const [first, second] = [church(), church()]
    await signUp(first)
    const email = address('password')
    const before = await existingAccount(email, first, 'ADMIN', 'Old-passw0rd')
    await signUp(second, email)
    const token = (await invitations(second))[0].token

    // Whoever set the password gets nothing from it, nor does the emailed link alone.
    const guesser = browser(second)
    await guesser.send('/api/auth/callback/credentials', {
      email,
      password: 'Old-passw0rd',
      csrfToken: await guesser.csrf(),
    })
    expect(await guesser.role()).toBeUndefined()
    const linked = await byEmailedLink(second, email)
    expect(await linked.role()).toBeUndefined()
    expect(await admins(second)).toBe(0)

    at.slug = second.slug
    const res = await accept(
      new Request(`${second.host}/api/auth/accept-invite`, {
        method: 'POST',
        body: JSON.stringify({ token, password: 'Old-passw0rd' }),
      }),
    )
    expect(res.status).toBe(200)
    expect(await linked.role()).toBe('ADMIN')
    expect(await roles(email)).toEqual({ [first.orgId]: 'ADMIN', [second.orgId]: 'ADMIN' })
    expect(await db.user.findUnique({ where: { email } })).toMatchObject({ password: before.password })
  })

  it('with passwords off loses the unproven password and its sessions on joining', async () => {
    process.env.ALLOW_LOCAL_PASSWORD_LOGIN = 'false'
    const [first, second] = [church(), church()]
    await signUp(first)
    const email = address('password-off')
    await existingAccount(email, first, 'ADMIN', 'Old-passw0rd')
    await signUp(second, email)

    expect(await (await byEmailedLink(second, email)).role()).toBe('ADMIN')

    expect(await db.user.findUnique({ where: { email } })).toMatchObject({ password: null, sessionVersion: 2 })
    delete process.env.ALLOW_LOCAL_PASSWORD_LOGIN
  })

  it('is made once by calls repeated and at once', async () => {
    const c = church()
    const email = address('repeat')

    const answers = await Promise.all(Array.from({ length: 5 }, () => signUp(c, email)))
    const token = (await invitations(c))[0].token
    answers.push(await signUp(c, email))

    expect(answers.map((a) => a.status).sort()).toEqual([200, 200, 200, 200, 200, 201])
    expect(await invitations(c)).toMatchObject([{ email, token }])
  })

  it('gets a 409 for one of two churches asking for one address at once', async () => {
    const [a, b] = [church(), church()]
    const answers = await Promise.all([signUp(a), signUp({ ...b, slug: a.slug })])
    expect(answers.map((x) => x.status).sort()).toEqual([201, 409])
  })

  it('is invited on a retry when the church has no administrator, even as its staff member', async () => {
    const c = church()
    await signUp(c)
    const email = address('repair')
    await existingAccount(email, c, 'STAFF')
    // Another church's administrator is not this church's.
    const elsewhere = church()
    await signUp(elsewhere)
    await existingAccount(address('elsewhere'), elsewhere, 'ADMIN')

    expect((await signUp(c, email)).body).toMatchObject({ created: false })
    expect(await (await byEmailedLink(c, email)).role()).toBe('ADMIN')
  })

  it('is not brought back while the church has another administrator', async () => {
    const c = church()
    await signUp(c)
    await existingAccount(address('other'), c, 'ADMIN')

    await signUp(c, address('removed'))

    expect(await invitations(c)).toEqual([])
    expect(await admins(c)).toBe(1)
  })

  it('gets a new link in place of one somebody else made, and of an address since corrected', async () => {
    const c = church()
    await signUp(c, address('typo'))
    const email = address('corrected')
    const former = await db.user.create({ data: { email: address('former') } })
    await db.invitation.create({
      data: { orgId: c.orgId, email, token: `${run}-old`, invitedBy: former.id, expiresAt: new Date(Date.now() + 60_000) },
    })
    await oldInvitation(c, address('bystander'), 'STAFF')

    await signUp(c, email)

    const open = (await invitations(c)).sort((a, b) => a.role.localeCompare(b.role))
    expect(open).toMatchObject([{ email, role: 'ADMIN' }, { email: address('bystander') }])
    expect(open).toHaveLength(2)
    expect(open[0].token).not.toBe(`${run}-old`)
  })

  it.each(['signs in', 'registers'])(
    'gets nothing from the link once another invited administrator %s first',
    async (how) => {
      const c = church()
      await signUp(c)
      const other = address(`first-${how[0]}`)
      const owner = address(`late-${how[0]}`)
      const theirs = await oldInvitation(c, other)
      await signUp(c, owner)
      const token = (await invitations(c)).find((i) => i.email === owner)!.token

      if (how === 'registers') expect(await registerWith(c, other, theirs)).toBe(200)
      else expect(await (await byEmailedLink(c, other)).role()).toBe('ADMIN')

      expect(await invitations(c)).toEqual([])
      expect(await registerWith(c, owner, token)).toBe(403)
      expect(await (await byEmailedLink(c, owner)).role()).toBeUndefined()
      await signUp(c, address(`late-corrected-${how[0]}`))
      expect(await invitations(c)).toEqual([])
      expect(await admins(c)).toBe(1)
    },
  )

  it('makes one administrator when the owner and another invited one join at once', async () => {
    for (let round = 0; round < 8; round++) {
      const c = church()
      await signUp(c)
      await oldInvitation(c, address(`race-other-${round}`))
      await signUp(c, address(`race-owner-${round}`))
      const [one, two] = await invitations(c)
      const [ada, bo] = await Promise.all(
        ['a', 'b'].map((who) => db.user.create({ data: { email: address(`race-${who}-${round}`) } })),
      )
      const older = one.expiresAt < two.expiresAt ? one : two
      const owners = older === one ? two : one

      await runInOrg({ orgId: c.orgId, slug: c.slug }, () =>
        Promise.all([joinChurch(ada.id, older), joinChurch(bo.id, owners)]),
      )

      // Whichever went first: the owner's never lands after the other's.
      const joined = await db.membership.findMany({ where: { orgId: c.orgId } })
      expect(joined.map((m) => m.userId)).toContain(ada.id)
      if (joined.length > 1) {
        const [owner, other] = [bo.id, ada.id].map((id) => joined.find((m) => m.userId === id)!)
        expect(owner.createdAt.getTime()).toBeLessThanOrEqual(other.createdAt.getTime())
      }
    }
  })

  it('loses the waiting invitation when a call finds an administrator, and nobody else’s does', async () => {
    const c = church()
    await signUp(c, address('waiting'))
    await oldInvitation(c, address('helper'), 'STAFF')
    await existingAccount(address('boss'), c, 'ADMIN')

    await signUp(c, address('waiting'))

    expect(await invitations(c)).toMatchObject([{ email: address('helper') }])
    expect(await invitations(c)).toHaveLength(1)
  })

  it('keeps their role when invited as staff to a church with no administrator', async () => {
    const c = church()
    await signUp(c)
    const email = address('viewer')
    await db.user.create({ data: { email, memberships: { create: { orgId: c.orgId, role: 'VIEWER' } } } })
    await oldInvitation(c, email, 'STAFF')

    expect(await (await byEmailedLink(c, email)).role()).toBe('VIEWER')
    expect(await invitations(c)).toEqual([])
  })

  it('is invited again after accepting, once the church has no administrator', async () => {
    const c = church()
    const email = address('again')
    await signUp(c, email)
    const used = (await invitations(c))[0].token
    await byEmailedLink(c, email)
    await db.membership.deleteMany({ where: { orgId: c.orgId } })

    await signUp(c, email)

    expect((await invitations(c))[0].token).not.toBe(used)
    expect(await (await byEmailedLink(c, email)).role()).toBe('ADMIN')
  })

  it('is mailed the same link by every call', async () => {
    const c = church()
    const sent = smtp.messages.length
    await signUp(c, address('resend'))
    const link = mailedLink(c, '/auth/register')
    await signUp(c, address('resend'))

    expect(smtp.messages).toHaveLength(sent + 2)
    expect(mailedLink(c, '/auth/register')).toBe(link)
  })

  it.each([
    ['not-set-up', { EMAIL_SERVER_HOST: '' }, 1],
    ['failed', { EMAIL_SERVER_PORT: '1' }, 1],
    ['limited', {}, 4],
  ])('is logged as not mailed (%s), by church and never by address', async (delivery, env, calls) => {
    const c = church()
    const email = address(`delivery-${delivery}`)
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
    logged.length = 0

    for (let call = 0; call < calls; call++) await signUp(c, email)
    vi.unstubAllEnvs()

    expect(logged).toContainEqual([{ delivery, orgId: c.orgId }, expect.any(String)])
    expect(JSON.stringify(logged)).not.toContain(email)
    expect(JSON.stringify(logged)).not.toContain('token=')
  })

  it('is invited by "Steward", whatever the account that sends it is called', async () => {
    const c = church()
    await signUp(church(), address('earlier'))
    await db.user.update({ where: { email: RESERVED }, data: { name: 'Mallory' } })

    await signUp(c, address('named'))

    const token = (await invitations(c))[0].token
    const shown = await runInOrg({ orgId: c.orgId, slug: c.slug }, () => validateInvitation(token))
    expect(shown?.inviter.name).toBe('Steward')
  })

  it('cannot be the address invitations are sent from', async () => {
    const c = church()
    await signUp(c)
    const boss = await existingAccount(address('inviting'), c, 'ADMIN')
    const spelt = 'Provisioning@Steward.INVALID'

    await expect(
      runInOrg({ orgId: c.orgId, slug: c.slug }, () => createInvitation(spelt, 'STAFF', boss.id)),
    ).rejects.toThrow('cannot be invited')
    const token = await oldInvitation(c, RESERVED)
    expect(await registerWith(c, spelt, token)).toBe(403)
    expect((await signUp(church(), spelt)).status).toBe(400)
  })

  it('is invited before the church has subscribed, which is not the same as revoked', async () => {
    resetPlatformClient({ getState: async () => undefined } as never)
    const c = church()

    await signUp(c, address('unsubscribed'))

    expect(await invitations(c)).toHaveLength(1)
    resetPlatformClient(null)
  })

  it('is nobody without ownerEmail', async () => {
    const c = church()
    const sent = smtp.messages.length
    expect((await signUp(c)).status).toBe(201)
    expect(await invitations(c)).toEqual([])
    expect(smtp.messages).toHaveLength(sent)
  })

  it('gets nothing for a revoked church', async () => {
    resetPlatformClient({ getState: async () => 'REVOKED' } as never)
    const c = church()

    expect((await signUp(c, address('revoked'))).status).toBe(201)

    expect(await invitations(c)).toEqual([])
    resetPlatformClient(null)
  })

  it('cannot be beaten to it through /setup', async () => {
    expect(await needsSetup()).toBe(false)
    const res = await setup(
      new NextRequest('http://localhost/api/setup', {
        method: 'POST',
        body: JSON.stringify({ name: 'Stranger', email: address('stranger'), password: 'Passw0rd-long' }),
      }),
    )
    expect(res.status).toBe(403)
    expect(await db.user.count({ where: { email: address('stranger') } })).toBe(0)
  })
})
