import { describe, it, expect, vi, beforeEach } from 'vitest'
import bcrypt from 'bcryptjs'

const { db, lock, limit, church } = vi.hoisted(() => ({
  church: { orgId: 'org-b' as string | null },
  db: {
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    membership: { upsert: vi.fn(), findUnique: vi.fn(), count: vi.fn() },
    invitation: { findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    $executeRaw: vi.fn(), // the team's lock
    account: { deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
  lock: { isAccountLocked: vi.fn(), recordLoginAttempt: vi.fn(), getLockoutRemaining: vi.fn() },
  limit: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/org-resolve', () => ({
  currentOrgId: async () => church.orgId,
  requireOrgId: async () => 'org-b',
  currentOrg: async () => ({ orgId: 'org-b', slug: 'b' }),
}))
vi.mock('@/lib/auth-lockout', () => lock)
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: limit, getClientIdentifier: () => 'ip' }))
vi.mock('@/lib/audit-log', () => ({ auditLog: vi.fn() }))

import { POST } from '@/app/api/auth/accept-invite/route'
import { authOptions } from '@/lib/auth-config'

const INVITATION = {
  id: 'i1', orgId: 'org-b', email: 'ada@example.org', role: 'ADMIN', token: 't',
  usedAt: null, expiresAt: new Date(Date.now() + 60_000),
}
const PASSWORD = 'Correct1horse'
const USER = { id: 'u1', email: INVITATION.email, password: bcrypt.hashSync(PASSWORD, 4) }

const accept = (body: unknown) =>
  POST(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', '')
  limit.mockResolvedValue({ success: true })
  lock.isAccountLocked.mockResolvedValue(false)
  db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db))
  db.invitation.findUnique.mockResolvedValue(INVITATION)
  db.invitation.findFirst.mockResolvedValue(INVITATION)
  db.user.findUnique.mockResolvedValue(USER)
  db.invitation.updateMany.mockResolvedValue({ count: 1 })
  db.account.deleteMany.mockResolvedValue({ count: 0 })
  db.membership.count.mockResolvedValue(1)
})

/** A membership is only ever added: one that exists keeps the role it has. */
const JOINED = {
  where: { userId_orgId: { userId: 'u1', orgId: 'org-b' } },
  create: { userId: 'u1', orgId: 'org-b', role: 'ADMIN' },
  update: {},
}

describe('accepting with an account that already exists', () => {
  it('adds the membership once the password proves it is theirs', async () => {
    const response = await accept({ token: 't', password: PASSWORD })

    expect(response.status).toBe(200)
    expect(db.membership.upsert).toHaveBeenCalledWith(JOINED)
    expect(db.invitation.updateMany).toHaveBeenCalledWith({
      where: { id: 'i1', usedAt: null, expiresAt: { gt: expect.any(Date) } },
      data: { usedAt: expect.any(Date) },
    })
    expect(db.user.update).not.toHaveBeenCalled()
    expect(db.user.create).not.toHaveBeenCalled()
  })

  it.each([
    ['a wrong password', USER],
    ['no such account', null],
    ['an account with no password', { ...USER, password: null }],
  ])('gives one answer for %s and changes nothing', async (_name, user) => {
    db.user.findUnique.mockResolvedValue(user)
    const response = await accept({ token: 't', password: 'Wrong1password' })

    expect(response.status).toBe(401)
    expect((await response.json()).error).toBe('That password does not match an account for this email address.')
    expect(db.membership.upsert).not.toHaveBeenCalled()
    expect(lock.recordLoginAttempt).toHaveBeenCalledWith(INVITATION.email, false)
  })

  it('adds nothing when somebody else took the invitation first', async () => {
    db.invitation.updateMany.mockResolvedValue({ count: 0 })
    expect((await accept({ token: 't', password: PASSWORD })).status).toBe(400)
    expect(db.membership.upsert).not.toHaveBeenCalled()
  })

  it('compares a password even when there is none, so the timing tells nothing', async () => {
    const compare = vi.spyOn(bcrypt, 'compare')
    // A real hash at the cost accounts use: anything else answers at once.
    const hash = expect.stringMatching(/^\$2[aby]\$12\$.{53}$/)
    db.user.findUnique.mockResolvedValue(null)
    await accept({ token: 't', password: PASSWORD })
    expect(compare).toHaveBeenCalledWith(PASSWORD, hash)
    compare.mockRestore()
  })

  it('answers 400 on an address that has no church', async () => {
    church.orgId = null
    expect((await accept({ token: 't', password: PASSWORD })).status).toBe(400)
    church.orgId = 'org-b'
  })

  it.each([
    ['used', { ...INVITATION, usedAt: new Date() }],
    ['expired', { ...INVITATION, expiresAt: new Date(0) }],
    ['unknown', null],
  ])('refuses an %s invitation', async (_name, invitation) => {
    db.invitation.findUnique.mockResolvedValue(invitation)
    expect((await accept({ token: 't', password: PASSWORD })).status).toBe(400)
    expect(db.membership.upsert).not.toHaveBeenCalled()
  })

  it.each([
    ['locked out', () => lock.isAccountLocked.mockResolvedValue(true), 429],
    ['over the limit', () => limit.mockResolvedValue({ success: false }), 429],
    ['passwords are off', () => vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false'), 403],
  ])('refuses when %s', async (_name, arrange, status) => {
    arrange()
    expect((await accept({ token: 't', password: PASSWORD })).status).toBe(status)
    expect(db.membership.upsert).not.toHaveBeenCalled()
  })
})

describe('accepting by signing in', () => {
  const user = { id: 'u1', email: 'Ada@Example.org' }
  const account = { provider: 'email' }

  it('does nothing while a sign-in link is only being asked for', async () => {
    await authOptions.callbacks.signIn({ user, account, email: { verificationRequest: true } })
    expect(db.membership.upsert).not.toHaveBeenCalled()
  })

  it('does nothing before the sign-in has succeeded', async () => {
    db.user.findUnique.mockResolvedValue({ id: 'u1', emailVerified: new Date() })
    await authOptions.callbacks.signIn({ user, account: { provider: 'google' } })
    expect(db.membership.upsert).not.toHaveBeenCalled()
  })

  const session = (provider: string) =>
    authOptions.callbacks.jwt({ token: { email: user.email }, user, account: { provider } })

  it('joins the church once it has', async () => {
    db.user.findUnique.mockResolvedValue({ ...USER, password: null })
    await session('email')
    expect(db.membership.upsert).toHaveBeenCalledWith(JOINED)
    expect(db.invitation.findFirst.mock.calls[0][0].where.email).toBe(INVITATION.email)
  })

  it('leaves password sign-in alone', async () => {
    await session('credentials')
    expect(db.membership.upsert).not.toHaveBeenCalled()
  })
})
