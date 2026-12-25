/**
 * Against a real database, because a mock cannot lose a race. Skipped without
 * TEST_DATABASE_URL; CI sets it. Setup counts administrators across the whole
 * installation, so it gets a schema of its own rather than the shared one.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execSync } from 'node:child_process'
import { NextRequest } from 'next/server'

const shared = process.env.TEST_DATABASE_URL

describe.skipIf(!shared)('several first setups at once', () => {
  const before = process.env.DATABASE_URL
  let POST: (request: NextRequest) => Promise<Response>
  let db: typeof import('@/lib/prisma-unscoped').unscopedPrisma

  beforeAll(async () => {
    const url = new URL(shared!)
    url.searchParams.set('schema', 'setup_race')
    process.env.DATABASE_URL = url.toString()
    execSync('npx prisma db push --skip-generate --force-reset', { stdio: 'ignore' })
    ;({ POST } = await import('@/app/api/setup/route'))
    ;({ unscopedPrisma: db } = await import('@/lib/prisma-unscoped'))
  }, 60_000)

  afterAll(async () => {
    await db.$executeRawUnsafe('DROP SCHEMA setup_race CASCADE')
    await db.$disconnect()
    process.env.DATABASE_URL = before
  })

  const setUp = (n: number) =>
    POST(
      new NextRequest('http://localhost/api/setup', {
        method: 'POST',
        body: JSON.stringify({ name: 'Ada', email: `ada${n}@example.org`, password: 'Admin1pass' }),
      }),
    )

  it.each([
    ['there is no church yet', false],
    ['the church already exists', true],
  ])('make one administrator and tell the rest it is done, when %s', async (_name, seeded) => {
    await db.user.deleteMany()
    await db.org.deleteMany()
    if (seeded) await db.org.create({ data: { id: 'o1', slug: 'primary', name: 'Church' } })

    const answers = await Promise.all(Array.from({ length: 5 }, (_, n) => setUp(n)))

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 403, 403, 403, 403])
    expect(await db.membership.count({ where: { role: 'ADMIN' } })).toBe(1)
  })
})
