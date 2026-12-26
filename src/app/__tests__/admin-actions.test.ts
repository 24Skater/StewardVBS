import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = () => ({
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  })
  return {
    prisma: { event: table(), studentCategory: table(), teacher: table(), scheduleSession: table() },
    executeRaw: vi.fn(),
    requireRole: vi.fn(),
    auditLog: vi.fn(),
    revalidatePath: vi.fn(),
    getActiveEvent: vi.fn(),
    verifySessionAccess: vi.fn(),
    redirect: vi.fn((to: string) => {
      throw new Error(`redirect ${to}`)
    }),
  }
})

vi.mock('@/lib/prisma', () => {
  const tx = { ...mocks.prisma, $executeRaw: mocks.executeRaw }
  return { prisma: { ...tx, $transaction: (change: (inside: typeof tx) => unknown) => change(tx) } }
})
vi.mock('@/lib/auth', () => ({ requireRole: mocks.requireRole }))
vi.mock('@/lib/audit-log', () => ({ auditLog: mocks.auditLog }))
vi.mock('@/lib/event', () => ({ getActiveEvent: mocks.getActiveEvent }))
vi.mock('@/lib/org-resolve', () => ({ requireOrgId: async () => 'org-1' }))
vi.mock('@/lib/resource-access', async (original) => ({
  ...(await original<typeof import('@/lib/resource-access')>()),
  verifySessionAccess: mocks.verifySessionAccess,
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))

import { addCategory, removeCategory, saveCategory } from '@/app/admin/categories/actions'
import { createEvent, deleteEvent, setActiveEvent, updateEvent } from '@/app/admin/events/actions'
import { createTeacher, deleteTeacher, toggleTeacherStatus, updateTeacher } from '@/app/admin/teachers/actions'
import { createSession, deleteSession } from '@/app/schedule/actions'
import { ForbiddenError, NotFoundError } from '@/lib/errors'
import { formOf } from '@/test/pages'

const { prisma } = mocks
const NOT_AN_ID = { not: 1 } as unknown as number
const NO_LONGER_ADMIN = 'You are no longer an administrator, so nothing was changed.'

/** Every way these actions can change the database. */
const writes = () =>
  Object.values(prisma).flatMap((table) => [table.create, table.update, table.updateMany, table.delete])
const expectNothingWritten = () => writes().forEach((write) => expect(write).not.toHaveBeenCalled())

beforeEach(() => {
  vi.resetAllMocks()
  mocks.redirect.mockImplementation((to: string) => {
    throw new Error(`redirect ${to}`)
  })
  mocks.requireRole.mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } })
  mocks.getActiveEvent.mockResolvedValue({ id: 3, year: 2026 })
})

describe('somebody who is no longer an administrator', () => {
  // The braces matter: Vitest would run a returned mock as clean-up.
  beforeEach(() => {
    mocks.requireRole.mockRejectedValue(new ForbiddenError('Forbidden'))
  })

  it.each([
    ['add an event', () => createEvent(formOf({ year: '2027' }))],
    ['change an event', () => updateEvent(3, formOf({ year: '2027' }))],
    ['add a category', () => addCategory(formOf({ name: 'Youth' }))],
    ['change a category', () => saveCategory(1, formOf({ name: 'Youth' }))],
    ['delete a category', () => removeCategory(1)],
    ['add a teacher', () => createTeacher(formOf({ name: 'Pat' }))],
    ['change a teacher', () => updateTeacher(1, formOf({ name: 'Pat' }))],
    ['delete a teacher', () => deleteTeacher(1)],
  ])('is told so when they try to %s', async (_, attempt) => {
    expect(await attempt()).toBe(NO_LONGER_ADMIN)
    expect(mocks.requireRole).toHaveBeenCalledWith('ADMIN')
    expectNothingWritten()
  })

  it.each([
    ['set the active event', () => setActiveEvent(3)],
    ['delete an event', () => deleteEvent(3)],
    ['deactivate a teacher', () => toggleTeacherStatus(3)],
  ])('cannot %s', async (_, attempt) => {
    await expect(attempt()).rejects.toThrow('Forbidden')
    expectNothingWritten()
  })

  it.each([
    ['add a session', () => createSession(formOf({ title: 'Songs' }))],
    ['delete a session', () => deleteSession(1)],
  ])('cannot %s, and is not told about administrators', async (_, attempt) => {
    expect(await attempt()).toBe('You can no longer change the schedule, so nothing was changed.')
    expect(mocks.requireRole).toHaveBeenCalledWith('STAFF')
    expectNothingWritten()
  })
})

describe('an id that is really a query', () => {
  it.each([
    ['event', () => updateEvent(NOT_AN_ID, formOf({ year: '2027' })), 'Invalid Event ID'],
    ['category', () => saveCategory(NOT_AN_ID, formOf({ name: 'Youth' })), 'Invalid Category ID'],
    ['deleted category', () => removeCategory(NOT_AN_ID), 'Invalid Category ID'],
    ['teacher', () => updateTeacher(NOT_AN_ID, formOf({ name: 'Pat' })), 'Invalid Teacher ID'],
    ['deleted teacher', () => deleteTeacher(NOT_AN_ID), 'Invalid Teacher ID'],
    ['session', () => deleteSession(NOT_AN_ID), 'Invalid Session ID'],
  ])('is refused for a %s', async (_, attempt, reason) => {
    expect(await attempt()).toBe(reason)
    expectNothingWritten()
  })

  it.each([
    ['setting the active event', () => setActiveEvent(NOT_AN_ID)],
    ['deleting an event', () => deleteEvent(NOT_AN_ID)],
    ['deactivating a teacher', () => toggleTeacherStatus(NOT_AN_ID)],
  ])('is refused when %s', async (_, attempt) => {
    await expect(attempt()).rejects.toThrow('Invalid')
    expectNothingWritten()
  })
})

describe('saving an event', () => {
  const FIELDS = { year: '2027', theme: ' True North ', startDate: '2027-06-14', endDate: '2027-06-18' }

  beforeEach(() => {
    prisma.event.create.mockResolvedValue({ id: 9 })
    prisma.event.findUnique.mockResolvedValue({ id: 3 })
  })

  it('stores what was typed, for this church', async () => {
    expect(await createEvent(formOf(FIELDS))).toBeUndefined()
    expect(prisma.event.create).toHaveBeenCalledWith({
      data: {
        orgId: 'org-1',
        year: 2027,
        theme: 'True North',
        startDate: new Date('2027-06-14'),
        endDate: new Date('2027-06-18'),
        isActive: false,
      },
    })
  })

  it('stores empty boxes as nothing', async () => {
    await createEvent(formOf({ year: '2027', theme: ' ', startDate: '', endDate: '' }))
    expect(prisma.event.create.mock.calls[0][0].data).toMatchObject({ theme: null, startDate: null, endDate: null })
  })

  it('allows an event of one day', async () => {
    expect(await createEvent(formOf({ ...FIELDS, endDate: FIELDS.startDate }))).toBeUndefined()
  })

  it.each([
    [{ year: '' }, 'Year must be between 2000 and 2100'],
    [{ year: '1999' }, 'Year must be between 2000 and 2100'],
    [{ year: '2026.5' }, 'Year must be between 2000 and 2100'],
    [{ year: 'next' }, 'Year must be between 2000 and 2100'],
    [{ startDate: 'soon' }, 'Start date is not a real date'],
    [{ endDate: 'later' }, 'End date is not a real date'],
    [{ endDate: '2027-06-13' }, 'End date must be on or after the start date'],
    [{ theme: 'x'.repeat(201) }, 'Theme must be 200 characters or less'],
  ])('refuses %j and says why, whether new or edited', async (over, reason) => {
    expect(await createEvent(formOf({ ...FIELDS, ...over }))).toBe(reason)
    expect(await updateEvent(3, formOf({ ...FIELDS, ...over }))).toBe(reason)
    expectNothingWritten()
  })

  it('refuses a second event for the same year', async () => {
    prisma.event.findFirst.mockResolvedValue({ id: 1 })
    expect(await createEvent(formOf(FIELDS))).toBe('There is already an event for 2027')
    expectNothingWritten()
  })

  it('does not count the event being edited as taking its own year', async () => {
    await updateEvent(3, formOf(FIELDS))
    expect(prisma.event.findFirst).toHaveBeenCalledWith({ where: { year: 2027, NOT: { id: 3 } } })
    expect(prisma.event.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: expect.objectContaining({ year: 2027, theme: 'True North' }),
    })
  })

  it('says so when the event was deleted in the meantime', async () => {
    prisma.event.findUnique.mockResolvedValue(null)
    expect(await updateEvent(3, formOf(FIELDS))).toBe('Event not found')
    expectNothingWritten()
  })

  it('records who saved it, and refreshes every screen', async () => {
    await createEvent(formOf(FIELDS))
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'admin-1', action: 'EVENT_CREATED', resourceId: '9' })
    )
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })
})

describe('the active event', () => {
  const others = (id: number) => ({ where: { NOT: { id } }, data: { isActive: false } })
  const before = (first: { mock: { invocationCallOrder: number[] } }, second: typeof first) =>
    expect(first.mock.invocationCallOrder[0]).toBeLessThan(second.mock.invocationCallOrder[0])

  beforeEach(() => {
    prisma.event.create.mockResolvedValue({ id: 9 })
    prisma.event.findUnique.mockResolvedValue({ id: 3 })
  })

  it('replaces the old one only after the new one is saved', async () => {
    await createEvent(formOf({ year: '2027', setActive: 'on' }))
    expect(prisma.event.updateMany).toHaveBeenCalledWith(others(9))
    before(prisma.event.create, prisma.event.updateMany)
  })

  it('is not switched off when the new one fails to save', async () => {
    prisma.event.create.mockRejectedValue(new Error('database is away'))
    await expect(createEvent(formOf({ year: '2027', setActive: 'on' }))).rejects.toThrow('database is away')
    expect(prisma.event.updateMany).not.toHaveBeenCalled()
  })

  it('is left alone by an event that is not active', async () => {
    await createEvent(formOf({ year: '2027' }))
    await updateEvent(3, formOf({ year: '2027' }))
    expect(prisma.event.updateMany).not.toHaveBeenCalled()
  })

  it('can be changed from the list', async () => {
    await setActiveEvent(3)
    expect(prisma.event.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { isActive: true } })
    expect(prisma.event.updateMany).toHaveBeenCalledWith(others(3))
    before(prisma.event.update, prisma.event.updateMany)
  })

  it('stays as it was when the chosen event is gone', async () => {
    prisma.event.update.mockRejectedValue(new Error('not found'))
    await expect(setActiveEvent(3)).rejects.toThrow('not found')
    expect(prisma.event.updateMany).not.toHaveBeenCalled()
  })
})

describe('deleting an event', () => {
  it('deletes only that one, records it, and goes back to the list', async () => {
    prisma.event.findUnique.mockResolvedValue({ year: 2025, theme: 'Reef' })
    await expect(deleteEvent(3)).rejects.toThrow('redirect /admin/events')
    expect(prisma.event.delete).toHaveBeenCalledWith({ where: { id: 3 } })
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'EVENT_DELETED', details: { year: 2025, theme: 'Reef' } })
    )
  })

  it('refuses one that is already gone', async () => {
    prisma.event.findUnique.mockResolvedValue(null)
    await expect(deleteEvent(3)).rejects.toThrow('Event not found')
    expectNothingWritten()
  })
})

describe('saving a category', () => {
  const FIELDS = { name: ' Juniors ', description: '', color: '#1D4ED8', order: '2', eventId: '' }

  beforeEach(() => {
    prisma.studentCategory.create.mockResolvedValue({ id: 5 })
    prisma.studentCategory.findUnique.mockResolvedValue({ id: 5, name: 'Juniors' })
  })

  it('stores what was typed, for every event unless one is chosen', async () => {
    expect(await addCategory(formOf(FIELDS))).toBeUndefined()
    expect(prisma.studentCategory.create).toHaveBeenCalledWith({
      data: { orgId: 'org-1', name: 'Juniors', description: null, color: '#1D4ED8', order: 2, eventId: null },
    })
  })

  it('can belong to one event', async () => {
    prisma.event.findUnique.mockResolvedValue({ id: 3 })
    await addCategory(formOf({ ...FIELDS, eventId: '3' }))
    expect(prisma.studentCategory.create.mock.calls[0][0].data.eventId).toBe(3)
  })

  it('refuses an event that is not there', async () => {
    prisma.event.findUnique.mockResolvedValue(null)
    expect(await addCategory(formOf({ ...FIELDS, eventId: '44' }))).toBe('Event not found')
    expectNothingWritten()
  })

  it('counts an empty order as first', async () => {
    await addCategory(formOf({ ...FIELDS, order: '' }))
    expect(prisma.studentCategory.create.mock.calls[0][0].data.order).toBe(0)
  })

  it.each([
    [{ name: '  ' }, 'Name is required'],
    [{ name: 'x'.repeat(101) }, 'Name must be 100 characters or less'],
    [{ description: 'x'.repeat(501) }, 'Description must be 500 characters or less'],
    [{ color: 'red' }, 'Color must be a # and six letters or numbers'],
    [{ color: '#12345' }, 'Color must be a # and six letters or numbers'],
    [{ color: '#1D4ED8;background:url(x)' }, 'Color must be a # and six letters or numbers'],
    [{ order: '-1' }, 'Order must be a whole number between 0 and 10000'],
    [{ order: '1.5' }, 'Order must be a whole number between 0 and 10000'],
    [{ order: '10001' }, 'Order must be a whole number between 0 and 10000'],
    [{ eventId: 'all' }, 'Invalid Event ID'],
  ])('refuses %j and says why, whether new or edited', async (over, reason) => {
    expect(await addCategory(formOf({ ...FIELDS, ...over }))).toBe(reason)
    expect(await saveCategory(5, formOf({ ...FIELDS, ...over }))).toBe(reason)
    expectNothingWritten()
  })

  it('refuses a name already used for the same event', async () => {
    prisma.studentCategory.findFirst.mockResolvedValue({ id: 1 })
    expect(await addCategory(formOf(FIELDS))).toBe('There is already a category called Juniors')
    expectNothingWritten()
  })

  it('lets a category keep its own name, and clears a colour that was removed', async () => {
    expect(await saveCategory(5, formOf({ ...FIELDS, color: '' }))).toBeUndefined()
    expect(prisma.studentCategory.findFirst).toHaveBeenCalledWith({
      where: { name: 'Juniors', eventId: null, NOT: { id: 5 } },
    })
    expect(prisma.studentCategory.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { name: 'Juniors', description: null, color: null, order: 2, eventId: null },
    })
  })

  it.each([
    ['saving', () => saveCategory(5, formOf(FIELDS))],
    ['deleting', () => removeCategory(5)],
  ])('says so when %s one that is gone', async (_, attempt) => {
    prisma.studentCategory.findUnique.mockResolvedValue(null)
    expect(await attempt()).toBe('Category not found')
    expectNothingWritten()
  })

  it('deletes one, and records its name', async () => {
    expect(await removeCategory(5)).toBeUndefined()
    expect(prisma.studentCategory.delete).toHaveBeenCalledWith({ where: { id: 5 } })
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CATEGORY_DELETED', details: { name: 'Juniors' } })
    )
  })
})

describe('saving a teacher', () => {
  const FIELDS = { name: ' Pat Doe ', email: 'pat@example.org', phone: '', bio: '' }

  beforeEach(() => {
    prisma.teacher.create.mockResolvedValue({ id: 4 })
    prisma.teacher.findUnique.mockResolvedValue({ id: 4, name: 'Pat Doe', isActive: true, _count: { students: 0 } })
  })

  it('stores what was typed, and empty boxes as nothing', async () => {
    expect(await createTeacher(formOf(FIELDS))).toBeUndefined()
    expect(prisma.teacher.create).toHaveBeenCalledWith({
      data: { orgId: 'org-1', name: 'Pat Doe', email: 'pat@example.org', phone: null, bio: null },
    })
  })

  it('needs a name', async () => {
    expect(await createTeacher(formOf({ ...FIELDS, name: ' ' }))).toBe('Name is required')
    expect(await updateTeacher(4, formOf({ ...FIELDS, name: '' }))).toBe('Name is required')
    expectNothingWritten()
  })

  it('keeps the photo that was uploaded', async () => {
    await updateTeacher(4, formOf({ ...FIELDS, profileImageUrl: '/api/files/teachers/a.jpg' }))
    expect(prisma.teacher.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: expect.objectContaining({ name: 'Pat Doe', profileImageUrl: '/api/files/teachers/a.jpg' }),
    })
  })

  it.each([true, false])('turns active %s the other way', async (isActive) => {
    prisma.teacher.findUnique.mockResolvedValue({ id: 4, isActive })
    await toggleTeacherStatus(4)
    expect(prisma.teacher.update).toHaveBeenCalledWith({ where: { id: 4 }, data: { isActive: !isActive } })
  })

  it('will not delete a teacher who still has children, even if the button was on an old page', async () => {
    prisma.teacher.findUnique.mockResolvedValue({ name: 'Pat Doe', _count: { students: 2 } })
    expect(await deleteTeacher(4)).toBe('Pat Doe still has students assigned')
    expectNothingWritten()
  })

  it('deletes one who has none', async () => {
    expect(await deleteTeacher(4)).toBeUndefined()
    expect(prisma.teacher.delete).toHaveBeenCalledWith({ where: { id: 4 } })
  })

  it('does nothing for a teacher who is already gone', async () => {
    prisma.teacher.findUnique.mockResolvedValue(null)
    await deleteTeacher(4)
    await toggleTeacherStatus(4)
    expectNothingWritten()
  })
})

describe('adding a session', () => {
  const nextYear = new Date().getFullYear() + 1
  const FIELDS = {
    title: ' Songs ',
    start: `${nextYear}-06-15T09:00`,
    end: `${nextYear}-06-15T09:45`,
    location: '',
    group: '',
    notes: '',
  }

  it('stores it in the active event, with empty boxes as nothing', async () => {
    expect(await createSession(formOf(FIELDS))).toBeUndefined()
    expect(prisma.scheduleSession.create).toHaveBeenCalledWith({
      data: {
        orgId: 'org-1',
        eventId: 3,
        title: 'Songs',
        start: new Date(FIELDS.start),
        end: new Date(FIELDS.end),
        location: null,
        group: null,
        notes: null,
      },
    })
  })

  it('cannot be put in another event by the browser', async () => {
    await createSession(formOf({ ...FIELDS, eventId: '99' }))
    expect(prisma.scheduleSession.create.mock.calls[0][0].data.eventId).toBe(3)
  })

  it.each([
    [{ title: '' }, 'Something is missing or too long. Check the title, times and notes.'],
    [{ start: 'morning' }, 'Something is missing or too long. Check the title, times and notes.'],
    [{ notes: 'x'.repeat(1001) }, 'Something is missing or too long. Check the title, times and notes.'],
    [{ end: FIELDS.start }, 'End time must be after start time.'],
    [{ end: `${nextYear + 20}-06-15T09:45` }, 'Session dates cannot be more than 10 years in the future.'],
  ])('refuses %j and says why', async (over, reason) => {
    expect(await createSession(formOf({ ...FIELDS, ...over }))).toBe(reason)
    expectNothingWritten()
  })

  it('says so when no event is active', async () => {
    mocks.getActiveEvent.mockRejectedValue(new NotFoundError('No active event found.'))
    expect(await createSession(formOf(FIELDS))).toBe('No active event found.')
  })

  it("deletes one only after checking it is this church's", async () => {
    mocks.verifySessionAccess.mockRejectedValue(new NotFoundError('Session not found'))
    expect(await deleteSession(8)).toBe('Session not found')
    expectNothingWritten()

    mocks.verifySessionAccess.mockResolvedValue(undefined)
    expect(await deleteSession(8)).toBeUndefined()
    expect(prisma.scheduleSession.delete).toHaveBeenCalledWith({ where: { id: 8 } })
  })
})
