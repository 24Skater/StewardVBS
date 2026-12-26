import { describe, it, expect, vi, beforeEach } from 'vitest'
import bcrypt from 'bcryptjs'

/** A small database with memory, so one test can walk an attack from end to end. */
const { db, church, store } = vi.hoisted(() => {
  const church = { orgId: 'org-a' }
  const store = { users: [] as any[], memberships: [] as any[], invitations: [] as any[], accounts: [] as any[] }
  const match = (row: any, where: any) =>
    Object.entries(where).every(([key, want]: [string, any]) =>
      want && typeof want === 'object' && 'gt' in want ? row[key] > want.gt : row[key] === want,
    )
  const invitationsHere = (where: any) =>
    store.invitations.filter((row) => row.orgId === church.orgId && match(row, where))
  const db: any = {
    user: {
      findUnique: async ({ where }: any) => store.users.find((row) => match(row, where)) ?? null,
      create: async ({ data }: any) => {
        const user = { id: `u${store.users.length + 1}`, sessionVersion: 1, ...data }
        store.users.push(user)
        return user
      },
      update: async ({ where, data }: any) => {
        const user = store.users.find((row) => row.id === where.id)
        const { sessionVersion, ...rest } = data
        Object.assign(user, rest, sessionVersion && { sessionVersion: user.sessionVersion + 1 })
      },
    },
    $executeRaw: async () => 1, // the team's lock
    membership: {
      findUnique: async ({ where }: any) =>
        store.memberships.find((row) => match(row, where.userId_orgId)) ?? null,
      count: async ({ where }: any) => store.memberships.filter((row) => match(row, where)).length,
      create: async ({ data }: any) => void store.memberships.push(data),
      upsert: async ({ where, create }: any) => {
        if (!store.memberships.some((row) => match(row, where.userId_orgId))) store.memberships.push(create)
      },
    },
    invitation: {
      deleteMany: async () => ({ count: 0 }), // hosted-owner.db.test.ts covers what goes
      findUnique: async ({ where }: any) => invitationsHere(where)[0] ?? null,
      findFirst: async ({ where }: any) => invitationsHere(where)[0] ?? null,
      update: async ({ where, data }: any) => void Object.assign(invitationsHere(where)[0], data),
      updateMany: async ({ where, data }: any) => {
        const rows = invitationsHere(where)
        rows.forEach((row) => Object.assign(row, data))
        return { count: rows.length }
      },
    },
    account: {
      findUnique: async ({ where }: any) =>
        store.accounts.find((row) => match(row, where.provider_providerAccountId)) ?? null,
      deleteMany: async ({ where }: any) => {
        const kept = store.accounts.filter((row) => !match(row, where))
        const count = store.accounts.length - kept.length
        store.accounts = kept
        return { count }
      },
    },
    $transaction: async (work: any) => work(db),
  }
  return { db, church, store }
})

vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/org-resolve', () => ({
  currentOrgId: async () => church.orgId,
  requireOrgId: async () => church.orgId,
  currentOrg: async () => ({ orgId: church.orgId, slug: church.orgId }),
}))
vi.mock('@/lib/auth-lockout', () => ({
  isAccountLocked: async () => false,
  recordLoginAttempt: async () => {},
  getLockoutRemaining: async () => 0,
}))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: async () => ({ success: true }),
  getClientIdentifier: () => 'ip',
}))
vi.mock('@/lib/audit-log', () => ({ auditLog: vi.fn() }))

import { POST as register } from '@/app/api/auth/register/route'
import { authOptions } from '@/lib/auth-config'
import { NextRequest } from 'next/server'
import { middleware } from '@/middleware'

const EMAIL = 'pastor@b.test'
const PASSWORD = 'Stranger1pass'

const passwordSignIn = () =>
  (authOptions.providers.find((provider: any) => provider.id === 'credentials') as any).options.authorize({
    email: EMAIL,
    password: PASSWORD,
  })

const post = (body: unknown) => new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) })

function inviteAtB() {
  store.invitations.push({
    id: 'i1', orgId: 'org-b', email: EMAIL, role: 'ADMIN', token: 't',
    usedAt: null, expiresAt: new Date(Date.now() + 60_000), invitedBy: 'b-admin',
  })
}

/** The session token Auth.js asks for once a sign-in has succeeded. */
function completeSignIn(account: object, profile?: object, user = store.users.find((row) => row.email === EMAIL)) {
  return authOptions.callbacks.jwt({ token: { email: user.email }, user: { ...user }, account, profile })
}
const followSignInLink = () => completeSignIn({ type: 'email', provider: 'email' })

/** Whether a session made earlier would still be accepted: the session callback's own rule. */
const stillSignedIn = async (token: object) =>
  (await authOptions.callbacks.session({ session: { user: {} }, token })).user !== null

/** A provider's ID token as stored when the login was linked. Only the payload is read. */
const idToken = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

const rolesAtB = () => store.memberships.filter((row) => row.orgId === 'org-b').map((row) => row.role)

beforeEach(() => {
  church.orgId = 'org-a'
  Object.assign(store, { users: [], memberships: [], invitations: [], accounts: [] })
  vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', '')
  vi.stubEnv('AZURE_AD_TENANT_ID', '')
})

describe('a stranger who registered somebody else’s address first', () => {
  it('gets nothing when that person is later invited and uses a sign-in link', async () => {
    // Made while registration was still open to anybody.
    store.users.push({ id: 'u1', email: EMAIL, password: bcrypt.hashSync(PASSWORD, 4), sessionVersion: 1 })
    store.memberships.push({ orgId: 'org-a', userId: 'u1', role: 'VIEWER' })

    church.orgId = 'org-b'
    inviteAtB()
    await followSignInLink()

    expect(rolesAtB()).toEqual([])
    await expect(passwordSignIn()).rejects.toThrow()
    expect(store.invitations[0].usedAt).toBeNull()
  })

  it('who did it through a Microsoft login of their own loses that link when the person joins', async () => {
    store.users.push({ id: 'u1', email: EMAIL, password: null, sessionVersion: 1 })
    store.accounts.push({ userId: 'u1', provider: 'microsoft-entra-id' })

    church.orgId = 'org-b'
    inviteAtB()
    await followSignInLink()

    expect(rolesAtB()).toEqual(['ADMIN'])
    expect(store.accounts).toEqual([])
    expect(store.users[0].sessionVersion).toBe(2)
  })
})

describe('joining by signing in', () => {
  beforeEach(() => {
    store.users.push({ id: 'u1', email: EMAIL, password: null, sessionVersion: 1 })
    church.orgId = 'org-b'
    inviteAtB()
  })

  it('marks the invitation used', async () => {
    await followSignInLink()
    expect(rolesAtB()).toEqual(['ADMIN'])
    expect(store.invitations[0].usedAt).toBeInstanceOf(Date)
  })

  it.each([
    ['expired', { expiresAt: new Date(0) }],
    ['used', { usedAt: new Date() }],
  ])('ignores an %s invitation', async (_name, change) => {
    Object.assign(store.invitations[0], change)
    await followSignInLink()
    expect(rolesAtB()).toEqual([])
  })

  it('with passwords off, ends the old password and the sessions made with it', async () => {
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false')
    store.users[0].password = 'left over'
    store.memberships.push({ userId: 'u1', orgId: 'org-a', role: 'VIEWER' })
    const theirs = { id: 'u1', sessionVersion: 1 }

    const mine = await followSignInLink()

    expect(rolesAtB()).toEqual(['ADMIN'])
    expect(store.users[0].password).toBeNull()
    await expect(stillSignedIn(theirs)).resolves.toBe(false)
    await expect(stillSignedIn(mine)).resolves.toBe(true)
  })

  it.each([
    ['', []],
    ['common', []],
    ['Organizations', []],
    ['church.onmicrosoft.com', ['ADMIN']],
  ])('through Microsoft, with tenant "%s", joins %j', async (tenant, roles) => {
    vi.stubEnv('AZURE_AD_TENANT_ID', tenant)
    store.accounts.push({ userId: 'u1', provider: 'microsoft-entra-id' })
    await completeSignIn({ provider: 'microsoft-entra-id' }, { email: EMAIL })
    expect(rolesAtB()).toEqual(roles)
    expect(store.accounts).toHaveLength(1)
  })

  it('does not join for a login whose own address is somebody else’s', async () => {
    const token = await completeSignIn({ provider: 'google' }, { email: 'x@evil.test' })
    expect(rolesAtB()).toEqual([])
    expect(token.id).toBe('u1')
  })

  it('does not break the sign-in when joining fails', async () => {
    const broken = vi.spyOn(db, '$transaction').mockRejectedValueOnce(new Error('down'))
    await expect(followSignInLink()).resolves.toMatchObject({ id: 'u1' })
    expect(broken).toHaveBeenCalled()
    broken.mockRestore()
  })
})

describe('a sign-in from a provider', () => {
  beforeEach(() => {
    store.users.push({ id: 'u1', email: EMAIL, sessionVersion: 1 })
    store.memberships.push({ orgId: 'org-a', userId: 'u1', role: 'STAFF' })
  })

  const attempt = (provider: string, profile: object) =>
    authOptions.callbacks.signIn({
      user: { id: 'u1', email: EMAIL },
      account: { provider },
      profile: { email: EMAIL, ...profile },
    })

  it.each(['google', 'auth0'])('is refused when %s has not verified the address', async (provider) => {
    await expect(attempt(provider, { email_verified: false })).resolves.toBe(false)
    await expect(attempt(provider, {})).resolves.toBe(false)
    await expect(attempt(provider, { email_verified: true })).resolves.toBe(true)
  })

  it('may spell the address in other letter case', async () => {
    await expect(attempt('google', { email_verified: true, email: 'Pastor@B.test' })).resolves.toBe(true)
  })

  describe.each(['google', 'auth0', 'microsoft-entra-id'])('whose address at %s is now another', (provider) => {
    const changed = () =>
      authOptions.callbacks.signIn({
        user: { id: 'u1', email: EMAIL },
        account: { provider, providerAccountId: 'sub-1' },
        profile: { email: 'renamed@elsewhere.test', email_verified: true },
      })
    const linked = (id_token: string | null) =>
      store.accounts.push({ userId: 'u1', provider, providerAccountId: 'sub-1', id_token })

    it('gets in when the login was linked with the account’s own address', async () => {
      linked(idToken({ email: 'Pastor@B.test' }))
      await expect(changed()).resolves.toBe(true)
    })

    it.each([
      ['with a stranger’s address', idToken({ email: 'renamed@elsewhere.test' })],
      ['with no ID token', null],
      ['with a token that cannot be read', 'not-a-token'],
    ])('is refused when the login was linked %s', async (_name, stored) => {
      linked(stored)
      await expect(changed()).resolves.toBe(false)
    })

    it('is refused when there is no linked login', async () => {
      await expect(changed()).resolves.toBe(false)
    })
  })
})

describe('a first sign-in without an invitation', () => {
  const ASK = '/auth/invitation-needed'
  const PROVIDERS = ['email', 'google', 'auth0', 'microsoft-entra-id']
  const attempt = (provider: string) =>
    authOptions.callbacks.signIn({
      user: { id: 'new', email: EMAIL },
      account: { provider, providerAccountId: 'sub-9' },
      profile: provider === 'email' ? undefined : { email: EMAIL, email_verified: true },
    })
  const account = (orgId: string) => {
    store.users.push({ id: 'u1', email: EMAIL, sessionVersion: 1 })
    store.memberships.push({ orgId, userId: 'u1', role: 'VIEWER' })
  }
  beforeEach(() => vi.stubEnv('AZURE_AD_TENANT_ID', '11111111-1111-1111-1111-111111111111'))

  it.each(PROVIDERS)('by %s gets the page that says to ask, and no account', async (provider) => {
    await expect(attempt(provider)).resolves.toBe(ASK)
    expect(store.users).toEqual([])
  })

  it.each(PROVIDERS)('by %s gets the same page with an account at another church', async (provider) => {
    account('org-b')
    await expect(attempt(provider)).resolves.toBe(ASK)
  })

  it.each(PROVIDERS)('by %s goes on for a member', async (provider) => {
    account('org-a')
    await expect(attempt(provider)).resolves.toBe(true)
  })

  it.each(PROVIDERS)('by %s goes on for somebody invited here', async (provider) => {
    church.orgId = 'org-b'
    inviteAtB()
    await expect(attempt(provider)).resolves.toBe(true)
  })

  it.each([
    ['for another church', {}],
    ['already used', { orgId: 'org-a', usedAt: new Date() }],
    ['expired', { orgId: 'org-a', expiresAt: new Date(0) }],
  ])('is not helped by an invitation %s', async (_name, change) => {
    inviteAtB()
    Object.assign(store.invitations[0], change)
    await expect(attempt('email')).resolves.toBe(ASK)
  })

  it('is refused before there is a church, so setup can still use the address', async () => {
    church.orgId = ''
    await expect(attempt('email')).resolves.toBe(ASK)
  })

  it('does not treat asking for a link any differently', async () => {
    const asked = authOptions.callbacks.signIn({
      user: { id: 'new', email: EMAIL },
      account: { provider: 'email' },
      email: { verificationRequest: true },
    })
    await expect(asked).resolves.toBe(true)
  })

  it('goes by the linked login, not by the address it carries now', async () => {
    store.users.push({ id: 'u9', email: 'other@b.test', sessionVersion: 1 })
    store.memberships.push({ orgId: 'org-a', userId: 'u9', role: 'STAFF' })
    store.accounts.push({ userId: 'u9', provider: 'google', providerAccountId: 'sub-9' })
    await expect(attempt('google')).resolves.toBe(true)
  })

  it('finds a member by an address written with capitals', async () => {
    account('org-a')
    const spelled = authOptions.callbacks.signIn({
      user: { id: 'new', email: 'Pastor@B.test' },
      account: { provider: 'email', providerAccountId: 'Pastor@B.test' },
    })
    await expect(spelled).resolves.toBe(true)
  })

  describe('with a Microsoft login that proves no address', () => {
    beforeEach(() => vi.stubEnv('AZURE_AD_TENANT_ID', ''))

    it('gets one answer whether or not the address has an account', async () => {
      await expect(attempt('microsoft-entra-id')).resolves.toBe(ASK)
      account('org-a')
      await expect(attempt('microsoft-entra-id')).resolves.toBe(ASK)
    })

    it('goes on once it is linked to a member', async () => {
      account('org-a')
      store.accounts.push({ userId: 'u1', provider: 'microsoft-entra-id', providerAccountId: 'sub-9' })
      await expect(attempt('microsoft-entra-id')).resolves.toBe(true)
    })
  })
})

describe('a session that opens nothing', () => {
  const read = (token: object) => authOptions.callbacks.session({ session: { user: {} }, token })

  it('says when the reason is that this is no member', async () => {
    store.users.push({ id: 'u1', email: EMAIL, sessionVersion: 1 })
    await expect(read({ id: 'u1', sessionVersion: 1 })).resolves.toMatchObject({ user: null, noMembership: true })
  })

  it('does not say so of a session that only went stale', async () => {
    store.users.push({ id: 'u1', email: EMAIL, sessionVersion: 2 })
    store.memberships.push({ orgId: 'org-a', userId: 'u1', role: 'STAFF' })
    expect(await read({ id: 'u1', sessionVersion: 1 })).not.toHaveProperty('noMembership')
  })
})

describe('a provider callback', () => {
  const forwarded = (path: string) => {
    const request = new NextRequest(`http://localhost${path}`, {
      headers: { cookie: 'authjs.session-token.0=a; __Secure-authjs.session-token=b; authjs.csrf-token=c' },
    })
    return middleware(request).headers.get('x-middleware-request-cookie')
  }

  it('carries no session, so a login cannot be added to whoever is signed in', () => {
    expect(forwarded('/api/auth/callback/google?code=1')).toBe('authjs.csrf-token=c')
    expect(forwarded('/api/auth/session')).toContain('session-token')
  })
})

describe('the church a request names itself', () => {
  const forwardedSlug = (headers: Record<string, string>) =>
    middleware(new NextRequest('http://localhost/api/auth/session', { headers })).headers.get(
      'x-middleware-request-x-steward-org-slug',
    )

  it('is ignored: only the host decides', () => {
    vi.stubEnv('PLATFORM_ROOT_DOMAIN', 'example.test')
    const sent = { 'x-steward-org-slug': 'victim' }
    expect(forwardedSlug({ ...sent, host: 'grace-stewardvbs.app.example.test' })).toBe('grace')
    expect(forwardedSlug({ ...sent, host: 'app.example.test' })).toBeNull()

    vi.stubEnv('PLATFORM_ROOT_DOMAIN', '')
    expect(forwardedSlug({ ...sent, host: 'localhost' })).toBeNull()
  })
})

describe('old session pieces on a provider callback', () => {
  const expired = (path: string) => {
    const cookie = 'authjs.session-token.0=a; __Secure-authjs.session-token.1=b; authjs.session-token=c; x.0=d'
    return middleware(new NextRequest(`http://localhost${path}`, { headers: { cookie } })).headers.getSetCookie()
  }

  it('are expired, and nothing else is', () => {
    expect(expired('/api/auth/callback/email')).toEqual([
      'authjs.session-token.0=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax',
      '__Secure-authjs.session-token.1=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure',
    ])
    expect(expired('/api/auth/session')).toEqual([])
  })
})

describe('with passwords turned off', () => {
  it('registers nobody', async () => {
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false')
    const response = await register(post({ email: EMAIL, password: PASSWORD }))

    expect(response.status).toBe(403)
    expect(store.users).toEqual([])
  })
})
