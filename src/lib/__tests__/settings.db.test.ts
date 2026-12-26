/** Against a real database. Skipped without TEST_DATABASE_URL; CI sets it. */
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runInOrg } from '../org-context'
import { unscopedPrisma as db } from '../prisma-unscoped'
import { getSettings, updateSettings } from '../settings'

const MIGRATION = 'prisma/migrations/20261226000000_retire_old_default_colour/migration.sql'

describe.skipIf(!process.env.TEST_DATABASE_URL)("a church's branding", () => {
  const run = `brand-${Date.now()}`
  const [grace, hope] = [`${run}-grace`, `${run}-hope`]
  const as = <T>(orgId: string, work: () => Promise<T>) => runInOrg({ orgId, slug: orgId }, work)
  const colourOf = async (orgId: string) => (await as(orgId, getSettings)).primaryColor

  beforeAll(async () => {
    await db.org.createMany({ data: [grace, hope].map((id) => ({ id, slug: id, name: id })) })
  })

  afterAll(async () => {
    await db.org.deleteMany({ where: { id: { in: [grace, hope] } } })
  })

  it('stays with that church', async () => {
    await as(hope, () => updateSettings({ siteName: 'Hope VBS', primaryColor: '#15803D' }))
    await as(grace, () => updateSettings({ siteName: 'Grace VBS', primaryColor: '#1D4ED8', logoUrl: 'data:grace' }))

    expect(await as(hope, getSettings)).toMatchObject({ siteName: 'Hope VBS', primaryColor: '#15803D', logoUrl: null })
    expect(await as(grace, getSettings)).toMatchObject({ siteName: 'Grace VBS', primaryColor: '#1D4ED8' })
  })

  it('keeps the logo when the form did not send one', async () => {
    await as(grace, () => updateSettings({ siteName: 'Grace', logoUrl: undefined }))
    expect((await as(grace, getSettings)).logoUrl).toBe('data:grace')
  })

  it.each([
    ['#2563eb', '#E8B847'],
    ['#2563EB', '#E8B847'],
    ['#E8B847', '#E8B847'],
    ['#15803D', '#15803D'],
  ])('the migration turns a stored %s into %s', async (stored, after) => {
    await as(hope, () => updateSettings({ primaryColor: stored }))
    // Rolled back, so it cannot change a church another test is using.
    const migrated = await db
      .$transaction(async (tx) => {
        await tx.$executeRawUnsafe(readFileSync(MIGRATION, 'utf8'))
        const row = await tx.appSettings.findUniqueOrThrow({ where: { orgId: hope } })
        throw Object.assign(new Error('roll back'), { colour: row.primaryColor })
      })
      .catch((error: { colour?: string }) => error.colour)
    expect(migrated).toBe(after)
    expect(await colourOf(hope)).toBe(stored)
  })
})
