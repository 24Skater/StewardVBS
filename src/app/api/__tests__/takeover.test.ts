import { describe, it, expect, vi, beforeEach } from 'vitest'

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
      update: async ({ where }: any) => void store.users.find((row) => row.id === where.id).sessionVersion++,
    },
    membership: {
      findUnique: async ({ where }: any) =>
        store.memberships.find((row) => match(row, where.userId_orgId)) ?? null,
      create: async ({ data }: any) => void store.memberships.push(data),
      upsert: async ({ where, create }: any) => {
        if (!store.memberships.some((row) => match(row, where.userId_orgId))) store.memberships.push(create)
      },
    },
    invitation: {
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

/** What a sign-in link does once it has been followed. */
async function followSignInLink() {
  const user = store.users.find((row) => row.email === EMAIL)
  await authOptions.events.signIn({ user, account: { provider: 'email' } })
}

const rolesAtB = () => store.memberships.filter((row) => row.orgId === 'org-b').map((row) => row.role)

beforeEach(() => {
  church.orgId = 'org-a'
  Object.assign(store, { users: [], memberships: [], invitations: [], accounts: [] })
  vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', '')
  vi.stubEnv('AZURE_AD_TENANT_ID', '')
})

describe('a stranger who registered somebody else’s address first', () => {
  it('gets nothing when that person is later invited and uses a sign-in link', async () => {
    expect((await register(post({ email: EMAIL, password: PASSWORD }))).status).toBe(200)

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

  it('joins an account with a password when passwords are turned off', async () => {
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false')
    store.users[0].password = 'left over'
    await followSignInLink()
    expect(rolesAtB()).toEqual(['ADMIN'])
  })

  it.each([
    ['', []],
    ['common', []],
    ['Organizations', []],
    ['church.onmicrosoft.com', ['ADMIN']],
  ])('through Microsoft, with tenant "%s", joins %j', async (tenant, roles) => {
    vi.stubEnv('AZURE_AD_TENANT_ID', tenant)
    store.accounts.push({ userId: 'u1', provider: 'microsoft-entra-id' })
    const account = { provider: 'microsoft-entra-id' }
    await authOptions.events.signIn({ user: store.users[0], account, profile: { email: EMAIL } })
    expect(rolesAtB()).toEqual(roles)
    expect(store.accounts).toHaveLength(1)
  })

  it('does not join for a login whose own address is somebody else’s', async () => {
    const account = { provider: 'google' }
    await authOptions.events.signIn({ user: store.users[0], account, profile: { email: 'x@evil.test' } })
    expect(rolesAtB()).toEqual([])
  })

  it('does not break the sign-in when joining fails', async () => {
    const broken = vi.spyOn(db, '$transaction').mockRejectedValueOnce(new Error('down'))
    await expect(followSignInLink()).resolves.toBeUndefined()
    expect(broken).toHaveBeenCalled()
    broken.mockRestore()
  })
})

describe('a sign-in from a provider', () => {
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

  it('is refused when it is linked to an account with another address', async () => {
    await expect(attempt('google', { email_verified: true, email: 'x@evil.test' })).resolves.toBe(false)
    await expect(attempt('google', { email_verified: true, email: 'Pastor@B.test' })).resolves.toBe(true)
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
