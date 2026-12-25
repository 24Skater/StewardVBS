/**
 * Every staff page and server action checks the caller itself. A layout or the
 * middleware is not enough: a request can skip the first, and the second only
 * sees that a cookie exists.
 */
import { describe, it, expect, vi } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const { refuse } = vi.hoisted(() => ({
  refuse: async () => {
    throw new Error('no role')
  },
}))
vi.mock('@/lib/auth', () => ({
  requireRole: refuse,
  requireAuth: refuse,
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

const SRC = path.resolve(__dirname, '../..')
const files = (readdirSync(SRC, { recursive: true }) as string[])
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => /\.tsx?$/.test(file) && !file.includes('__tests__'))

const STAFF = /^app\/(admin|attendance|checkin|dashboard|reports|schedule|students)\/(.*\/)?page\.tsx$/
const pages = files.filter((file) => STAFF.test(file))

describe('a staff page', () => {
  it('is found', () => expect(pages.length).toBeGreaterThan(20))

  it.each(pages)('%s checks the caller before anything else', async (file) => {
    const { default: Page } = await import(/* @vite-ignore */ path.join(SRC, file))
    const props = { params: Promise.resolve({ id: '1' }), searchParams: Promise.resolve({}) }
    await expect((async () => Page(props))()).rejects.toThrow('no role')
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

describe('a server action', () => {
  const sources = files
    .map((file) => [file, readFileSync(path.join(SRC, file), 'utf8')] as const)
    .filter(([, source]) => /^\s*['"]use server['"]/m.test(source))

  it.each(sources)('in %s checks the role first', (_file, source) => {
    const whole = /^['"]use server['"]/.test(source)
    const bodies = whole
      ? opening(source, /^export async function [^{]*\{/gm)
      : opening(source, /^\s+['"]use server['"];?/gm)

    expect(bodies.length).toBeGreaterThan(0)
    for (const body of bodies) {
      expect(body).toMatch(
        /^(return sentenceIfRefused\(async \(\) => \{ )?(const \w+ = )?await requireRole\(/,
      )
    }
  })
})
