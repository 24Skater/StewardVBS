/** Two churches in a real database, because a mock would agree to reach into the wrong one. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth', () => ({ requireRole: async () => ({ user: { id: 'admin-1', role: 'ADMIN' } }) }))
vi.mock('@/lib/audit-log', () => ({ auditLog: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

import { addCategory, removeCategory, saveCategory } from '@/app/admin/categories/actions'
import { createEvent, deleteEvent, setActiveEvent, updateEvent } from '@/app/admin/events/actions'
import { deleteTeacher, toggleTeacherStatus } from '@/app/admin/teachers/actions'
import { runInOrg } from '@/lib/org-context'
import { unscopedPrisma as db } from '@/lib/prisma-unscoped'
import { formOf } from '@/test/pages'

describe.skipIf(!process.env.TEST_DATABASE_URL)('an administrator of one church', () => {
  const RUN = `actions-${Date.now()}`
  const [OURS, THEIRS] = [`${RUN}-ours`, `${RUN}-theirs`]
  const here = <T>(run: () => Promise<T>) => runInOrg({ orgId: OURS, slug: OURS }, run)
  const activeYears = async (orgId: string) =>
    (await db.event.findMany({ where: { orgId, isActive: true } })).map(({ year }) => year)
  let ours: { event: number; older: number }
  let theirs: { event: number; category: number; teacher: number }

  beforeAll(async () => {
    for (const id of [OURS, THEIRS]) await db.org.create({ data: { id, slug: id, name: id } })
  })

  beforeEach(async () => {
    const inBoth = { where: { orgId: { in: [OURS, THEIRS] } } }
    await db.studentCategory.deleteMany(inBoth)
    await db.teacher.deleteMany(inBoth)
    await db.event.deleteMany(inBoth)
    const event = (orgId: string, year: number, isActive: boolean) =>
      db.event.create({ data: { orgId, year, isActive } }).then(({ id }) => id)
    ours = { event: await event(OURS, 2026, true), older: await event(OURS, 2025, false) }
    theirs = {
      event: await event(THEIRS, 2026, true),
      category: (await db.studentCategory.create({ data: { orgId: THEIRS, name: 'Youth' } })).id,
      teacher: (await db.teacher.create({ data: { orgId: THEIRS, name: 'Lee' } })).id,
    }
  })

  afterAll(async () => {
    await db.org.deleteMany({ where: { id: { in: [OURS, THEIRS] } } })
  })

  it("switches only their own church's other events off", async () => {
    await here(() => setActiveEvent(ours.older))
    expect(await activeYears(OURS)).toEqual([2025])
    expect(await activeYears(THEIRS)).toEqual([2026])

    expect(await here(() => createEvent(formOf({ year: '2027', setActive: 'on' })))).toBeUndefined()
    expect(await activeYears(OURS)).toEqual([2027])
    expect(await activeYears(THEIRS)).toEqual([2026])
  })

  it('keeps the active event when the new one is refused', async () => {
    const reason = await here(() => createEvent(formOf({ year: '2025', setActive: 'on' })))
    expect(reason).toBe('There is already an event for 2025')
    expect(await activeYears(OURS)).toEqual([2026])
  })

  it('leaves one active when two administrators choose different events at once', async () => {
    for (let round = 0; round < 10; round++) {
      await here(() => Promise.all([setActiveEvent(ours.event), setActiveEvent(ours.older)]))
      expect(await activeYears(OURS)).toHaveLength(1)
    }
  })

  it('adds a year once when two administrators add it at once', async () => {
    const add = () => createEvent(formOf({ year: '2031' }))
    const said = await here(() => Promise.all([add(), add()]))
    expect(said.filter(Boolean)).toEqual(['There is already an event for 2031'])
  })

  it("cannot change or delete another church's records by their number", async () => {
    const attempts = [
      () => setActiveEvent(theirs.event),
      () => updateEvent(theirs.event, formOf({ year: '2030' })),
      () => deleteEvent(theirs.event),
      () => saveCategory(theirs.category, formOf({ name: 'Taken' })),
      () => removeCategory(theirs.category),
      () => toggleTeacherStatus(theirs.teacher),
      () => deleteTeacher(theirs.teacher),
    ]
    for (const attempt of attempts) await here(async () => attempt()).catch(() => {})

    expect(await activeYears(THEIRS)).toEqual([2026])
    expect(await activeYears(OURS)).toEqual([2026])
    expect(await db.studentCategory.findUnique({ where: { id: theirs.category } })).toMatchObject({ name: 'Youth' })
    expect(await db.teacher.findUnique({ where: { id: theirs.teacher } })).toMatchObject({ isActive: true })
  })

  it("cannot file a category under another church's event", async () => {
    const reason = await here(() => addCategory(formOf({ name: 'Kids', eventId: String(theirs.event) })))
    expect(reason).toBe('Event not found')
    expect(await db.studentCategory.count({ where: { eventId: theirs.event } })).toBe(0)
  })

  it('may use a category name another church uses, but not twice', async () => {
    expect(await here(() => addCategory(formOf({ name: 'Youth' })))).toBeUndefined()
    expect(await here(() => addCategory(formOf({ name: 'Youth' })))).toBe('There is already a category called Youth')
    expect(await here(() => addCategory(formOf({ name: 'Youth', eventId: String(ours.event) })))).toBeUndefined()
  })
})
