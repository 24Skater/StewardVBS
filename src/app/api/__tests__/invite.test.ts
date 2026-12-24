import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSmtp, decodeMail } from '@/lib/__tests__/helpers/fake-smtp'
import { applyOrgScope } from '@/lib/tenancy'

/**
 * Two churches in one in-memory database, behind the real tenancy guard: the
 * fake applies `applyOrgScope` exactly as lib/prisma.ts does.
 */
const { state, limit } = vi.hoisted(() => ({
  state: { orgId: 'org-a', rows: [] as any[] },
  limit: vi.fn(),
}))

const ORGS: Record<string, any> = {
  'org-a': { slug: 'a', name: 'Our Church', settings: { churchName: 'Grace <b>Church</b>' } },
  'org-b': { slug: 'b', name: 'Our Church', settings: null },
}
const USERS: Record<string, any> = {
  'admin-a': { name: 'Pat <Lee>', email: 'pat@a.org' },
  'admin-b': { name: null, email: 'kim@b.org' },
}

vi.mock('@/lib/prisma', () => {
  const run = (operation: string, args: any, act: (_args: any) => unknown) => {
    applyOrgScope('invitation', operation, args, state.orgId)
    return act(args)
  }
  const matches = (row: any, where: any) =>
    Object.entries(where).every(([key, want]: [string, any]) => {
      if (want && typeof want === 'object' && 'gt' in want) return row[key] > want.gt
      return row[key] === want
    })
  const find = (where: any) => state.rows.filter((row) => matches(row, where))
  const withInviter = (row: any) => row && { ...row, inviter: USERS[row.invitedBy] }
  const remove = (where: any) => {
    const gone = find(where)
    state.rows = state.rows.filter((row) => !gone.includes(row))
    return gone
  }

  return {
    prisma: {
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      org: { findUnique: async ({ where }: any) => ORGS[where.id] },
      invitation: {
        create: async (a: any) =>
          run('create', a, ({ data }) => {
            const row = { id: `inv-${state.rows.length + 1}-${data.orgId}`, usedAt: null, ...data }
            state.rows.push(row)
            return row
          }),
        findUnique: async (a: any) => run('findUnique', a, ({ where }) => withInviter(find(where)[0]) ?? null),
        findMany: async (a: any) => run('findMany', a, ({ where }) => find(where).map(withInviter)),
        deleteMany: async (a: any) => run('deleteMany', a, ({ where }) => remove(where)),
        delete: async (a: any) =>
          run('delete', a, ({ where }) => {
            if (!remove(where).length) throw new Error('not found')
          }),
      },
    },
  }
})
vi.mock('@/lib/org-resolve', () => ({ requireOrgId: async () => state.orgId }))
vi.mock('@/lib/auth', () => ({
  requireRole: async () => ({
    user: { id: state.orgId === 'org-a' ? 'admin-a' : 'admin-b', ...USERS[state.orgId === 'org-a' ? 'admin-a' : 'admin-b'] },
  }),
}))
vi.mock('@/lib/audit-log', () => ({ auditLog: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: limit }))

import { POST, GET, DELETE } from '@/app/api/admin/invite/route'
import { POST as RESEND } from '@/app/api/admin/invite/resend/route'

const EMAIL = 'new@example.org'
const json = (body: unknown) =>
  new Request('http://localhost/api/admin/invite', { method: 'POST', body: JSON.stringify(body) })
const invite = async (role = 'STAFF', email = EMAIL) => (await POST(json({ email, role }))).json()

let server: Awaited<ReturnType<typeof fakeSmtp>> | undefined
let output: ReturnType<typeof vi.spyOn>[]

async function useServer(mode: 'accept' | 'reject') {
  server = await fakeSmtp(mode)
  vi.stubEnv('EMAIL_SERVER_HOST', '127.0.0.1')
  vi.stubEnv('EMAIL_SERVER_PORT', String(server.port))
}

/** Everything written to the process's output, console and logger alike. */
const printed = () => JSON.stringify(output.map((spy) => spy.mock.calls.map((call: unknown[]) => String(call))))

beforeEach(() => {
  state.orgId = 'org-a'
  state.rows = []
  limit.mockReset().mockResolvedValue({ success: true })
  vi.stubEnv('NEXTAUTH_URL', 'https://vbs.church.org/')
  vi.stubEnv('PLATFORM_ROOT_DOMAIN', '')
  vi.stubEnv('EMAIL_SERVER_HOST', '')
  vi.stubEnv('EMAIL_SERVER_USER', '')
  output = [
    vi.spyOn(console, 'log'),
    vi.spyOn(console, 'error'),
    vi.spyOn(console, 'warn'),
    vi.spyOn(process.stdout, 'write'),
  ]
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await server?.close()
  server = undefined
})

describe('inviting', () => {
  it('emails who, which church, the role in plain words, the link and the expiry', async () => {
    await useServer('accept')
    const body = await invite()

    expect(body.delivery).toBe('sent')
    expect(body.invitation.inviteUrl).toMatch(/^https:\/\/vbs\.church\.org\/auth\/register\?token=[0-9a-f]{64}$/)
    const mail = decodeMail(server!.messages[0])
    expect(mail).toContain(`To: ${EMAIL}`)
    expect(mail).toContain('Pat <Lee> invited you')
    expect(mail).toContain('Grace <b>Church</b>')
    expect(mail).toContain('a staff member')
    expect(mail).toContain(body.invitation.inviteUrl)
    expect(mail).toMatch(/works until \w+ \d+, \d{4}.*UTC/)
  })

  it('escapes names in the HTML part', async () => {
    await useServer('accept')
    await invite()
    const html = decodeMail(server!.messages[0]).split('Content-Type: text/html')[1]
    expect(html).toContain('Pat &lt;Lee&gt;')
    expect(html).toContain('Grace &lt;b&gt;Church')
    expect(html).not.toContain('<b>')
  })

  it('names no church when the app knows none', async () => {
    await useServer('accept')
    state.orgId = 'org-b'
    await invite('ADMIN')
    const mail = decodeMail(server!.messages[0])
    expect(mail).toContain('kim@b.org invited you to join Steward VBS as an administrator')
    expect(mail).not.toContain('Our Church')
  })

  it.each([
    ['accept', 'sent'],
    ['reject', 'failed'],
    [null, 'not-set-up'],
  ] as const)('with a %s server reports %s, creates it, and logs no address or link', async (mode, delivery) => {
    if (mode) await useServer(mode)
    const body = await invite()

    expect(body).toMatchObject({ success: true, delivery })
    expect(body.invitation.inviteUrl).toContain('token=')
    expect(state.rows).toHaveLength(1)
    expect(printed()).not.toContain(EMAIL)
    expect(printed()).not.toContain(state.rows[0].token)
  })

  it('points a hosted church at its own address', async () => {
    vi.stubEnv('PLATFORM_ROOT_DOMAIN', 'example.test')
    const body = await invite()
    expect(body.invitation.inviteUrl).toMatch(/^https:\/\/a-stewardvbs\.app\.example\.test\/auth\/register\?token=/)
  })
})

describe('sending again', () => {
  it('sends the same link', async () => {
    const first = await invite()
    await useServer('accept')

    const body = await (await RESEND(json({ id: first.invitation.id }))).json()

    expect(body).toMatchObject({ delivery: 'sent', invitation: { inviteUrl: first.invitation.inviteUrl } })
    expect(decodeMail(server!.messages[0])).toContain(first.invitation.inviteUrl)
  })

  it('is limited per invitation', async () => {
    const { invitation } = await invite()
    limit.mockResolvedValue({ success: false, retryAfter: 120 })
    await useServer('accept')

    const response = await RESEND(json({ id: invitation.id }))

    expect(response.status).toBe(429)
    expect((await response.json()).error).toContain('2 minutes')
    expect(limit).toHaveBeenCalledWith(`invite-resend:${invitation.id}`, expect.anything())
    expect(server!.messages).toHaveLength(0)
  })

  it('still works when the limiter has no Redis', async () => {
    const { invitation } = await invite()
    limit.mockRejectedValue(new Error('Redis is required in production'))
    expect((await RESEND(json({ id: invitation.id }))).status).toBe(200)
  })

  it.each([
    ['expired', { expiresAt: new Date(0) }],
    ['used', { usedAt: new Date() }],
  ])('refuses an %s invitation', async (_label, change) => {
    const { invitation } = await invite()
    state.rows = state.rows.map((row) => ({ ...row, ...change }))
    expect((await RESEND(json({ id: invitation.id }))).status).toBe(404)
  })
})

describe('two churches', () => {
  async function bothInvite(emailForB = EMAIL) {
    const a = await invite()
    state.orgId = 'org-b'
    const b = await invite('STAFF', emailForB)
    return { a: a.invitation, b: b.invitation }
  }

  it('inviting the same address leaves the other church’s invitation', async () => {
    await bothInvite()
    await invite()
    expect(state.rows.map((row) => row.orgId).sort()).toEqual(['org-a', 'org-b'])
  })

  it('lists only its own', async () => {
    const { b } = await bothInvite('other@example.org')
    const { invitations } = await (await GET()).json()
    expect(invitations.map((i: any) => i.id)).toEqual([b.id])
  })

  it('cannot resend or delete the other’s', async () => {
    const { a } = await bothInvite()

    expect((await RESEND(json({ id: a.id }))).status).toBe(404)
    const url = `http://localhost/api/admin/invite?id=${a.id}`
    expect((await DELETE(new Request(url, { method: 'DELETE' }))).status).toBe(404)
    expect(state.rows).toHaveLength(2)
  })
})
