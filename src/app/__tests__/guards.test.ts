/**
 * Every page, route and server action checks the caller itself. A layout or the
 * middleware is not enough: a request can skip the first, and the second only
 * sees that a cookie exists. A new page or route fails here until it asks for a
 * role or is listed below as public.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const { asked, refuse } = vi.hoisted(() => {
  const asked = vi.fn()
  return {
    asked,
    refuse: async (role?: string) => {
      asked(role ?? 'any member')
      const { UnauthorizedError } = await import('@/lib/errors')
      throw new UnauthorizedError('no role')
    },
  }
})
vi.mock('@/lib/auth', () => ({
  requireRole: refuse,
  requireAuth: () => refuse(),
  getSession: async () => ({ user: { id: 'u1' } }),
}))
vi.mock('@/lib/prisma', () => ({
  prisma: new Proxy(
    {},
    {
      get: () => {
        throw new Error('read the database before checking')
      },
    },
  ),
}))
// With no object storage the picture route has nothing to guard and says 404.
vi.mock('@/lib/storage/objects', () => ({ isStorageConfigured: () => true }))

const PUBLIC = new Set([
  'app/page.tsx',
  'app/auth/error/page.tsx',
  'app/auth/forgot-password/page.tsx',
  'app/auth/invitation-needed/page.tsx',
  'app/auth/register/page.tsx',
  'app/auth/reset-password/[token]/page.tsx',
  'app/auth/signin/page.tsx',
  'app/auth/verify/page.tsx',
  'app/billing/required/page.tsx',
  'app/setup/page.tsx',
  // These check a token, a secret or nothing by design, not a role.
  'app/api/auth/[...nextauth]/route.ts',
  'app/api/auth/accept-invite/route.ts',
  'app/api/auth/check-lockout/route.ts',
  'app/api/auth/forgot-password/route.ts',
  'app/api/auth/register/route.ts',
  'app/api/auth/reset-password/route.ts',
  'app/api/branding/icon/route.ts',
  'app/api/health/route.ts',
  'app/api/health/live/route.ts',
  'app/api/health/ready/route.ts',
  'app/api/internal/provision/route.ts',
  'app/api/setup/route.ts',
  'app/api/webhooks/google-forms/route.ts',
])

const SRC = path.resolve(__dirname, '../..')
const files = (readdirSync(SRC, { recursive: true }) as string[])
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => /\.tsx?$/.test(file) && !file.includes('__tests__'))

const guarded = (name: RegExp) => files.filter((file) => name.test(file) && !PUBLIC.has(file))
const pages = guarded(/^app\/(.*\/)?page\.tsx$/)
const routes = guarded(/^app\/(.*\/)?route\.ts$/)
const isAdmin = (file: string) => /^app\/(api\/)?admin\//.test(file)
// A Viewer gets the dashboard and nothing else.
const isForViewers = (file: string) => file === 'app/dashboard/page.tsx'
const expectRole = (file: string) => {
  if (!isForViewers(file)) expect(asked).toHaveBeenCalledWith(isAdmin(file) ? 'ADMIN' : 'STAFF')
}
const load = (file: string) => import(/* @vite-ignore */ path.join(SRC, file))
const params = () => Promise.resolve({ id: '1', kind: 'students', name: 'a.jpg' })

beforeEach(() => asked.mockClear())

it('lists no public file that is gone', () => {
  expect([...PUBLIC].filter((file) => !files.includes(file))).toEqual([])
})

describe('a page', () => {
  it('is found', () => expect(pages.length).toBeGreaterThan(20))

  it.each(pages)('%s checks the caller before anything else', async (file) => {
    const { default: Page } = await load(file)
    const props = { params: params(), searchParams: Promise.resolve({}) }
    await expect((async () => Page(props))()).rejects.toThrow('no role')
    expectRole(file)
  })
})

describe('a route', () => {
  const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

  it('is found', () => expect(routes.length).toBeGreaterThan(8))

  it.each(routes)('%s refuses every method with 401', async (file) => {
    const route = await load(file)
    const methods = METHODS.filter((method) => route[method])
    expect(methods.length).toBeGreaterThan(0)
    for (const method of methods) {
      asked.mockClear()
      const request = new NextRequest('http://localhost/x?id=1', { method })
      const response: Response = await route[method](request, { params: params() })
      expect(response.status, method).toBe(401)
      expectRole(file)
    }
  })
})

/** The first lines of code after each place `start` matches. */
function opening(source: string, start: RegExp): string[] {
  return [...source.matchAll(start)].map((match) =>
    source
      .slice(match.index + match[0].length)
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('//'))
      .slice(0, 2)
      .join(' '),
  )
}

const actionSources = files
  .map((file) => [file, readFileSync(path.join(SRC, file), 'utf8').replaceAll('\r\n', '\n')] as const)
  .filter(([, source]) => /^\s*['"]use server['"]/m.test(source))

describe('a server action', () => {
  it.each(actionSources)('in %s checks the role first', (file, source) => {
    const whole = /^['"]use server['"]/.test(source)
    const bodies = whole
      ? opening(source, /^export async function [^{]*\{/gm)
      : opening(source, /^\s+['"]use server['"];?/gm)

    expect(bodies.length).toBeGreaterThan(0)
    const role = isAdmin(file) ? '"ADMIN"' : '"(STAFF|ADMIN)"'
    for (const body of bodies) {
      expect(body).toMatch(
        new RegExp(`^(return sentenceIfRefused\\(async \\(\\) => \\{ )?(const \\w+ = )?await requireRole\\(${role}`),
      )
    }
  })

  // A caller chooses these values: `{ "not": 1 }` in a query matches every other row.
  it.each(actionSources)('in %s checks the type of every id it is sent', (_file, source) => {
    const actions = source.matchAll(/^(?:export )?async function \w+\(([^)]*)\) \{\n([\s\S]*?)^\}/gm)
    for (const [, signature, body] of actions) {
      if (!/['"]use server['"]/.test(body) && !/^['"]use server['"]/.test(source)) continue
      for (const [, name, type] of signature.matchAll(/(\w+): (\w+)/g)) {
        if (type !== 'number' && type !== 'string') continue
        // removeMember checks its own, where the database test can reach it.
        const checked = new RegExp(
          `validateId\\(${name}\\b|Number\\.isInteger\\(${name}\\)|removeMember\\(session\\.user\\.id, ${name}\\)`,
        )
        expect(body, name).toMatch(checked)
      }
    }
  })
})

// A Viewer is a member, so `requireAuth` would let one open a child's picture.
it.each([
  ['app/api/files/[kind]/[name]/route.ts', 'GET'],
  ['app/api/upload/image/route.ts', 'POST'],
])('%s asks for staff', async (file, method) => {
  const route = await load(file)
  await route[method](new NextRequest('http://localhost/x', { method }), { params: params() })
  expect(asked).toHaveBeenCalledWith('STAFF')
})
