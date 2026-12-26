import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const table = () => ({
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    upsert: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
  })
  return {
    prisma: {
      student: table(),
      event: table(),
      attendance: table(),
      payment: table(),
      scheduleSession: table(),
      teacher: table(),
      studentTeacher: table(),
      studentParent: table(),
      studentEmergencyContact: table(),
      studentEvent: table(),
    },
    requireRole: vi.fn(),
    auditLog: vi.fn(),
    redirect: vi.fn(),
    checkInAction: vi.fn(),
    togglePaidAction: vi.fn(),
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/auth', () => ({ requireRole: mocks.requireRole }))
vi.mock('@/lib/audit-log', () => ({ auditLog: mocks.auditLog }))
vi.mock('@/lib/org-resolve', () => ({ requireOrgId: async () => 'org-1' }))
vi.mock('@/lib/categories', () => ({ getCategories: async () => [{ id: 1, name: 'Youth' }] }))
vi.mock('@/app/students/[id]/actions', () => ({
  checkInAction: mocks.checkInAction,
  togglePaidAction: mocks.togglePaidAction,
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))

import ProfilePage from '@/app/students/[id]/page'
import EditPage from '@/app/students/[id]/edit/page'
import EmergencyPage from '@/app/students/[id]/emergency/page'
import EventsPage from '@/app/students/[id]/events/page'
import ParentsPage from '@/app/students/[id]/parents/page'
import TeachersPage from '@/app/students/[id]/teachers/page'
import ImportPage from '@/app/students/import/page'
import { ImportResults } from '@/app/students/import/StudentImportForm'
import NewPage from '@/app/students/new/page'
import { actionsIn, aStudent, fieldNames, formOf, html, text } from '@/test/pages'

const { prisma } = mocks
const forStudent = (id = '7') => ({ params: Promise.resolve({ id }) })

const student = (over: object = {}) => ({
  ...aStudent(),
  parents: [],
  emergencyContacts: [],
  teachers: [],
  events: [],
  ...over,
})

const saved = (over: object = {}) => prisma.student.findUnique.mockResolvedValue(student(over))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.requireRole.mockResolvedValue({ user: { id: 'u1' } })
  for (const table of Object.values(prisma)) table.findMany.mockResolvedValue([])
  prisma.event.findFirst.mockResolvedValue({ id: 3, year: 2026, theme: 'True North' })
  prisma.payment.findFirst.mockResolvedValue(null)
  saved()
})

afterEach(() => vi.unstubAllEnvs())

describe('every page about one student', () => {
  const PAGES = [
    ['profile', ProfilePage],
    ['edit', EditPage],
    ['parents', ParentsPage],
    ['emergency', EmergencyPage],
    ['teachers', TeachersPage],
    ['events', EventsPage],
  ] as const

  it.each(PAGES)('%s refuses somebody who is not staff, before reading the child', async (_, Page) => {
    mocks.requireRole.mockRejectedValue(new Error('Forbidden'))

    await expect(Page(forStudent())).rejects.toThrow('Forbidden')
    expect(prisma.student.findUnique).not.toHaveBeenCalled()
  })

  it.each(PAGES)('%s is not found for a student who does not exist', async (_, Page) => {
    prisma.student.findUnique.mockResolvedValue(null)

    await expect(Page(forStudent())).rejects.toThrow('NOT_FOUND')
    await expect(Page(forStudent('abc'))).rejects.toThrow('NOT_FOUND')
  })

  it.each(PAGES)('%s puts no button inside a link', async (_, Page) => {
    expect(html(await Page(forStudent()))).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>).)*<button/)
  })

  it.each(PAGES)('%s puts no block inside a paragraph, which browsers rewrite and React then rejects', async (_, Page) => {
    const event = { id: 3, year: 2026, theme: null, isActive: true, startDate: null, endDate: null, _count: { attendances: 0 } }
    prisma.event.findMany.mockResolvedValue([event])
    saved({ allergies: 'Peanuts', events: [{ eventId: 3, event, enrolledAt: new Date() }] })

    expect(html(await Page(forStudent()))).not.toMatch(/<p\b[^>]*>(?:(?!<\/p>).)*<(?:div|p|ul|form)\b/)
  })
})

describe('profile', () => {
  const open = async (over: object = {}) => {
    saved(over)
    return ProfilePage(forStudent())
  }

  it('leads with medical and emergency information', async () => {
    const words = text(await open({ allergies: 'Peanuts', medicalNotes: 'Asthma' }))

    expect(words).toContain('Peanuts')
    expect(words.indexOf('Medical Information')).toBeLessThan(words.indexOf('Emergency Contacts'))
    expect(words.indexOf('Emergency Contacts')).toBeLessThan(words.indexOf('Basic Information'))
  })

  it('leaves medical information out when there is none', async () => {
    expect(text(await open())).not.toContain('Medical Information')
  })

  it('shows the emergency contact typed on the student form, ready to call', async () => {
    const page = await open({ emergencyContact: 'Grandma Jo', emergencyPhone: '555-0110' })

    expect(text(page)).toContain('Grandma Jo')
    expect(text(page)).not.toContain('No emergency contacts added')
    expect(html(page)).toContain('href="tel:555-0110"')
  })

  it('warns when there is really no emergency contact', async () => {
    expect(text(await open())).toContain('No emergency contacts added. Please add at least one.')
  })

  it('still warns when the only contact has no number to call', async () => {
    const words = text(await open({ emergencyContact: 'Grandma Jo' }))

    expect(words).toContain('Grandma Jo')
    expect(words).toContain('No phone number to call. Please add one.')
  })

  it('labels a parent or contact that comes from the student form, and only those', async () => {
    const typed = { parentName: 'Rick', emergencyContact: 'Jo', emergencyPhone: '555-0110' }
    expect(text(await open(typed)).match(/From the student form/g)).toHaveLength(2)

    const listed = {
      parents: [{ id: 1, name: 'Dana', relationship: null, phone: null, email: null, isPrimary: true, canPickup: true }],
      emergencyContacts: [{ id: 1, name: 'May', relationship: null, phone: '555-0100', altPhone: null }],
    }
    const words = text(await open({ ...typed, ...listed }))
    expect(words).not.toContain('From the student form')
    expect(words).not.toContain('Rick')
  })

  it('lists managed contacts in the order to call them', async () => {
    const contact = { relationship: 'Aunt', altPhone: null }
    const words = text(
      await open({
        emergencyContacts: [
          { ...contact, id: 1, name: 'May', phone: '555-0100' },
          { ...contact, id: 2, name: 'Jo', phone: '555-0101', altPhone: '555-0109' },
        ],
      })
    )

    expect(words).toMatch(/1\. May .*2\. Jo .*555-0109/)
  })

  it('says who may collect the child, and only them', async () => {
    const parent = { relationship: null, phone: null, email: null, isPrimary: false }
    const page = text(
      await open({
        parents: [
          { ...parent, id: 1, name: 'Dana', canPickup: true, isPrimary: true },
          { ...parent, id: 2, name: 'Rick', canPickup: false },
        ],
      })
    )

    expect(page).toMatch(/Dana Primary Authorized for pickup Rick/)
    expect(page.match(/Authorized for pickup/g)).toHaveLength(1)
  })

  it('shows a birthday on the day it was entered, wherever the server is', async () => {
    vi.stubEnv('TZ', 'America/Chicago')
    expect(new Date('2017-03-09T00:00:00Z').getDate()).toBe(8)

    const words = text(await open({ dateOfBirth: new Date('2017-03-09T00:00:00Z') }))

    expect(words).toContain('3/9/2017 (Age:')
  })

  it('shows whether photos are allowed', async () => {
    expect(text(await open({ photoConsent: true }))).toContain('Photo Consent Yes')
    expect(text(await open({ photoConsent: false }))).toContain('Photo Consent No')
  })

  it('shows teachers, enrolments, attendance and schedule', async () => {
    const day = new Date('2026-06-02T14:00:00Z')
    prisma.attendance.findMany.mockResolvedValue([{ id: 1, eventId: 3, date: day }])
    prisma.scheduleSession.findMany.mockResolvedValue(
      Array.from({ length: 6 }, (_, id) => ({ id, title: `Crafts ${id}`, start: day, end: day, location: 'Hall' }))
    )
    const words = text(
      await open({
        teachers: [{ id: 1, role: 'Buddy', teacher: { name: 'Ms. Lee', profileImage: null, profileImageUrl: null } }],
        events: [{ event: { id: 3, year: 2026, theme: 'True North', isActive: true }, enrolledAt: day }],
      })
    )

    expect(words).toMatch(/Ms\. Lee Buddy/)
    expect(words).toContain('2026 – True North Active')
    expect(words).toContain('1 day attended')
    expect(words).toContain('Recent Check-ins')
    expect(words).toContain('Crafts 4')
    expect(words).not.toContain('Crafts 5')
    expect(words).toContain('+ 1 more sessions')
  })

  it.each([
    [null, 'Mark Paid', 'Unpaid'],
    [{ paidAt: new Date('2026-06-01T12:00:00Z') }, 'Mark Unpaid', 'Paid on'],
  ])('offers the opposite of the payment state', async (payment, button, status) => {
    prisma.payment.findFirst.mockResolvedValue(payment)

    const words = text(await open())

    expect(words).toContain(button)
    expect(words).toContain(status)
  })

  it('wires both buttons to this student', async () => {
    const [checkIn, togglePaid] = actionsIn(await open())

    await checkIn()
    await togglePaid()

    expect(mocks.checkInAction.mock.calls[0][0]).toBe(7)
    expect(mocks.togglePaidAction.mock.calls[0][0]).toBe(7)
  })

  it('still opens when no event is active', async () => {
    prisma.event.findFirst.mockResolvedValue(null)

    const words = text(await open())

    expect(words).toContain("Maeve O'Brien")
    expect(words).not.toContain('Active event')
  })
})

describe('add and edit forms', () => {
  const FILLED = {
    name: 'New Name',
    category: 'Youth',
    size: 'AL',
    dateOfBirth: '2017-03-09',
    grade: '3rd',
    parentName: 'Dana',
    parentPhone: '555-0102',
    parentEmail: 'dana@example.com',
    emergencyContact: 'Jo',
    emergencyPhone: '555-0110',
    emergencyRelationship: 'Aunt',
    allergies: 'Peanuts',
    medicalNotes: 'Asthma',
    photoConsent: 'on',
    notes: 'Shy',
  }
  const STORED = { ...FILLED, dateOfBirth: new Date('2017-03-09'), photoConsent: true }

  it('adding saves every field the form shows', async () => {
    prisma.student.create.mockResolvedValue({ id: 12 })
    const page = await NewPage()

    expect(fieldNames(html(page)).sort()).toEqual(Object.keys(FILLED).sort())
    await actionsIn(page)[0](formOf(FILLED))

    expect(prisma.student.create).toHaveBeenCalledWith({ data: { orgId: 'org-1', ...STORED } })
    expect(mocks.redirect).toHaveBeenCalledWith('/students/12')
  })

  it('editing saves every field the form shows, and the photo', async () => {
    const page = await EditPage(forStudent())
    const filled = { ...FILLED, profileImageUrl: '/api/files/photo/a.png' }

    expect(fieldNames(html(page)).sort()).toEqual(Object.keys(filled).sort())
    await actionsIn(page)[0](formOf(filled))

    expect(prisma.student.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { ...STORED, profileImageUrl: '/api/files/photo/a.png' },
    })
  })

  it('an unticked photo consent is saved as no', async () => {
    const { photoConsent: _unticked, ...rest } = FILLED
    await actionsIn(await EditPage(forStudent()))[0](formOf(rest))

    expect(prisma.student.update.mock.calls[0][0].data.photoConsent).toBe(false)
  })

  it.each([
    ['name', 'Student name is required'],
    ['category', 'Category is required'],
  ])('neither form saves without a %s', async (missing, message) => {
    const form = () => formOf({ ...FILLED, [missing]: ' ' })
    const [add] = actionsIn(await NewPage())
    const [edit] = actionsIn(await EditPage(forStudent()))

    await expect(add(form())).rejects.toThrow(message)
    await expect(edit(form())).rejects.toThrow(message)
    expect(prisma.student.create).not.toHaveBeenCalled()
    expect(prisma.student.update).not.toHaveBeenCalled()
  })

  it('deleting asks for an administrator, not just staff', async () => {
    const [, remove] = actionsIn(await EditPage(forStudent()))
    mocks.requireRole.mockImplementation(async (role: string) => {
      if (role === 'ADMIN') throw new Error('Forbidden')
      return { user: { id: 'u1' } }
    })

    await expect(remove()).rejects.toThrow('Forbidden')
    expect(prisma.student.delete).not.toHaveBeenCalled()
  })

  it('deleting removes this student and records who did it', async () => {
    const [, remove] = actionsIn(await EditPage(forStudent()))
    await remove()

    expect(prisma.student.delete).toHaveBeenCalledWith({ where: { id: 7 } })
    expect(mocks.auditLog).toHaveBeenCalledWith(expect.objectContaining({ action: 'STUDENT_DELETED' }))
  })
})

describe('parents', () => {
  it('saves every field the form shows', async () => {
    const page = await ParentsPage(forStudent())
    const form = {
      name: 'Dana',
      relationship: 'Mother',
      phone: '555-0102',
      email: 'dana@example.com',
      isPrimary: 'on',
      canPickup: 'on',
    }

    expect(fieldNames(html(page)).sort()).toEqual(Object.keys(form).sort())
    await actionsIn(page)[0](formOf(form))

    expect(prisma.studentParent.create).toHaveBeenCalledWith({
      data: { ...form, orgId: 'org-1', studentId: 7, isPrimary: true, canPickup: true },
    })
  })

  it('says where the parent on the profile comes from, and how to remove them', async () => {
    saved({ parentName: 'Rick', parentPhone: '555-0199' })
    const page = await ParentsPage(forStudent())

    expect(text(page)).toContain('Rick, 555-0199 is on the student form')
    expect(html(page)).toContain('href="/students/7/edit"')
  })

  it('has no such notice when the list is in charge, or there is nobody', async () => {
    expect(text(await ParentsPage(forStudent()))).not.toContain('student form')
    const parent = { id: 1, name: 'Dana', relationship: null, phone: null, email: null, isPrimary: true, canPickup: true }
    saved({ parentName: 'Rick', parents: [parent] })
    expect(text(await ParentsPage(forStudent()))).not.toContain('Rick')
  })

  it('removes the parent on that row', async () => {
    const parent = { relationship: null, phone: '555-0102', email: 'd@example.com', isPrimary: true, canPickup: true }
    saved({ parents: [{ ...parent, id: 31, name: 'Dana' }] })
    const page = await ParentsPage(forStudent())

    expect(html(page)).toMatch(/Remove<span class="sr-only"> Dana/)
    expect(text(page)).toContain('Can Pickup')
    await actionsIn(page)[0]()

    expect(prisma.studentParent.delete).toHaveBeenCalledWith({ where: { id: 31 } })
  })
})

describe('emergency contacts', () => {
  it('saves every field the form shows', async () => {
    const page = await EmergencyPage(forStudent())
    const form = { name: 'May', relationship: 'Aunt', phone: '555-0100', altPhone: '555-0101', priority: '2' }

    expect(fieldNames(html(page)).sort()).toEqual(Object.keys(form).sort())
    await actionsIn(page)[0](formOf(form))

    expect(prisma.studentEmergencyContact.create).toHaveBeenCalledWith({
      data: { ...form, orgId: 'org-1', studentId: 7, priority: 2 },
    })
  })

  it('does not claim there is no contact when the student form has one', async () => {
    saved({ emergencyContact: 'Grandma Jo', emergencyPhone: '555-0110' })
    const words = text(await EmergencyPage(forStudent()))

    expect(words).toContain('Grandma Jo, 555-0110 is on the student form')
    expect(words).not.toContain('No emergency contacts added')
  })

  it('warns when the contact on the student form has no number', async () => {
    saved({ emergencyContact: 'Grandma Jo' })

    expect(text(await EmergencyPage(forStudent()))).toContain('No phone number for Grandma Jo!')
  })

  it('warns when there is none anywhere', async () => {
    expect(text(await EmergencyPage(forStudent()))).toContain('No emergency contacts added!')
  })

  it('removes the contact on that row', async () => {
    const contact = { id: 41, name: 'May', relationship: null, phone: '555-0100', altPhone: null }
    saved({ emergencyContacts: [contact] })
    const page = await EmergencyPage(forStudent())

    expect(html(page)).toContain('href="tel:555-0100"')
    await actionsIn(page)[0]()

    expect(prisma.studentEmergencyContact.delete).toHaveBeenCalledWith({ where: { id: 41 } })
  })
})

describe('teachers', () => {
  const lee = { id: 5, name: 'Ms. Lee', email: 'lee@example.com', profileImage: null, profileImageUrl: null }

  it('assigns the chosen teacher and role', async () => {
    prisma.teacher.findMany.mockResolvedValue([lee])
    const page = await TeachersPage(forStudent())

    expect(fieldNames(html(page))).toEqual(['teacherId', 'role'])
    expect(html(page)).toContain('<option value="5">Ms. Lee</option>')
    await actionsIn(page)[0](formOf({ teacherId: '5', role: 'Buddy' }))

    expect(prisma.studentTeacher.create).toHaveBeenCalledWith({
      data: { orgId: 'org-1', studentId: 7, teacherId: 5, role: 'Buddy' },
    })
  })

  it('removes the assignment, not the teacher', async () => {
    prisma.teacher.findMany.mockResolvedValue([lee])
    saved({ teachers: [{ id: 61, teacherId: 5, role: 'Buddy', teacher: lee }] })
    const page = await TeachersPage(forStudent())

    expect(text(page)).toContain('All available teachers are already assigned')
    await actionsIn(page)[0]()

    expect(prisma.studentTeacher.delete).toHaveBeenCalledWith({ where: { id: 61 } })
    expect(prisma.teacher.delete).not.toHaveBeenCalled()
  })

  it('leads to adding a teacher when the church has none', async () => {
    expect(html(await TeachersPage(forStudent()))).toContain('href="/admin/teachers/new"')
  })
})

describe('event enrolment', () => {
  const event = (id: number, isActive: boolean) => ({
    id,
    year: 2020 + id,
    theme: 'True North',
    isActive,
    startDate: new Date('2026-06-01T12:00:00Z'),
    endDate: null,
    _count: { attendances: 9 },
  })

  it('enrols in one event and leaves the other', async () => {
    prisma.event.findMany.mockResolvedValue([event(5, true), event(4, false)])
    saved({ events: [{ eventId: 4 }] })
    const page = await EventsPage(forStudent())
    const [enroll, leave] = actionsIn(page)

    expect(html(page)).toMatch(/Enroll<span class="sr-only"> 2025.*Remove<span class="sr-only"> 2024/)
    await enroll()
    await leave()

    expect(prisma.studentEvent.upsert.mock.calls[0][0].create).toEqual({ orgId: 'org-1', studentId: 7, eventId: 5 })
    expect(prisma.studentEvent.deleteMany).toHaveBeenCalledWith({ where: { studentId: 7, eventId: 4 } })
  })

  it('leads to creating an event when there is none', async () => {
    expect(html(await EventsPage(forStudent()))).toContain('href="/admin/events/new"')
  })
})

describe('import', () => {
  it('documents the columns, and marks only name and category as required', async () => {
    const page = html(await ImportPage())
    const required = [...page.matchAll(/font-mono[^>]*>(\w+)<\/td><td[^>]*>Required</g)].map(([, column]) => column)

    expect(required).toEqual(['name', 'category'])
    expect(page).toMatch(/<a[^>]*href="\/api\/students\/import\/template"[^>]*download=""/)
  })

  it('keeps the file picker inside its label, so it can be reached from the keyboard', async () => {
    expect(html(await ImportPage())).toMatch(/<label[^>]*focus-within:ring-2[^>]*><input type="file"/)
  })

  it('reports every row, with the reason for each problem', () => {
    const words = text(
      <ImportResults
        result={{
          created: 1,
          skipped: 1,
          errors: 1,
          results: [
            { row: 2, name: 'Ana', status: 'created' },
            { row: 3, name: 'Ben', status: 'skipped', reason: 'Already exists' },
            { row: 4, name: 'Cy', status: 'error', reason: 'Category is required' },
          ],
        }}
      />
    )

    expect(words).toContain('1 created, 1 skipped (already exist), 1 with errors')
    expect(words).toMatch(/2 Ana Created — 3 Ben Skipped Already exists 4 Cy Error Category is required/)
    expect(words).toContain('View Students')
  })

  it('does not offer to view students when none were created', () => {
    const result = { created: 0, skipped: 0, errors: 0, results: [] }

    expect(text(<ImportResults result={result} />)).not.toContain('View Students')
  })
})
