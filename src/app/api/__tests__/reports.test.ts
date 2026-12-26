import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { prisma, requireRole } = vi.hoisted(() => ({
  prisma: {
    student: { findMany: vi.fn() },
    attendance: { findMany: vi.fn() },
    teacher: { findUnique: vi.fn() },
  },
  requireRole: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ prisma }))
vi.mock('@/lib/auth', () => ({ requireRole }))

import { GET as attendance } from '@/app/api/reports/attendance/route'
import { GET as students } from '@/app/api/reports/students/route'
import { FIELDS } from '@/app/reports/students/fields'
import { ForbiddenError } from '@/lib/errors'
import { aStudent } from '@/test/pages'

const ask = async (route: typeof students, params: Record<string, string>) => {
  const response = await route(new NextRequest(`http://localhost/api/reports?${new URLSearchParams(params)}`))
  return { status: response.status, body: await response.json() }
}
const related = { payments: [], attendances: [], parents: [], emergencyContacts: [], teachers: [] }

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  prisma.student.findMany.mockResolvedValue([])
  prisma.attendance.findMany.mockResolvedValue([])
})

describe.each([
  ['students', students],
  ['attendance', attendance],
])('the %s report', (_, route) => {
  it('is for staff only, and reads nothing for anybody else', async () => {
    requireRole.mockRejectedValue(new ForbiddenError('Forbidden'))
    expect((await ask(route, { eventId: '3', date: '2026-06-15' })).status).toBe(403)
    expect(requireRole).toHaveBeenCalledWith('STAFF')
    expect(prisma.student.findMany).not.toHaveBeenCalled()
  })

  it.each(['', 'abc', '0'])('refuses the event "%s"', async (eventId) => {
    expect((await ask(route, { eventId, date: '2026-06-15' })).status).toBe(400)
  })

  it('does not pass on what the database said', async () => {
    prisma.student.findMany.mockRejectedValue(new Error('column "medicalNotes" at db.internal'))
    const { status, body } = await ask(route, { eventId: '3', date: '2026-06-15' })
    expect(status).toBe(500)
    expect(JSON.stringify(body)).not.toContain('db.internal')
  })
})

describe('the student report', () => {
  it('can fill every column the page offers', async () => {
    const day = new Date('2017-05-01')
    prisma.student.findMany.mockResolvedValue([
      { ...aStudent({ dateOfBirth: day, grade: '3rd', allergies: 'Nuts', medicalNotes: 'Asthma', notes: 'Shy' }), ...related,
        parents: [{ name: 'Ann', phone: '555-0101', email: 'ann@example.org' }],
        emergencyContacts: [{ name: 'Bo', phone: '555-0102', relationship: 'Uncle' }] },
    ])
    const { body } = await ask(students, { eventId: '3', fields: FIELDS.map(({ key }) => key).join(',') })
    for (const { key } of FIELDS) {
      expect(body.students[0][key], key).not.toBeUndefined()
      expect(body.students[0][key], key).not.toBeNull()
    }
  })

  it('sends only the details asked for, so notes do not leak into a shirt list', async () => {
    prisma.student.findMany.mockResolvedValue([{ ...aStudent({ medicalNotes: 'Asthma' }), ...related }])
    const { body } = await ask(students, { eventId: '3', fields: 'name,size,password' })
    expect(body.students).toEqual([{ name: "Maeve O'Brien", size: 'YM' }])
  })

  it('looks only at children enrolled in the event, with that teacher', async () => {
    await ask(students, { eventId: '3', teacherId: '4', category: 'Youth' })
    expect(prisma.student.findMany.mock.calls[0][0].where).toEqual({
      events: { some: { eventId: 3 } },
      category: 'Youth',
      teachers: { some: { teacherId: 4 } },
    })
  })

  it('falls back to the contacts typed on older records', async () => {
    prisma.student.findMany.mockResolvedValue([{ ...aStudent({ parentName: 'Old Ann', emergencyContact: 'Old Bo' }), ...related }])
    const { body } = await ask(students, { eventId: '3', fields: 'parentName,emergencyContact' })
    expect(body.students).toEqual([{ parentName: 'Old Ann', emergencyContact: 'Old Bo' }])
  })

  it.each(['abc', '1.5', '0', '-4'])('refuses the teacher "%s" instead of ignoring it', async (teacherId) => {
    expect((await ask(students, { eventId: '3', teacherId })).status).toBe(400)
    expect(prisma.student.findMany).not.toHaveBeenCalled()
  })
})

describe('the attendance report', () => {
  it('asks for one whole day', async () => {
    await ask(attendance, { eventId: '3', date: '2026-06-15' })
    expect(prisma.attendance.findMany.mock.calls[0][0].where).toEqual({
      eventId: 3,
      date: { gte: new Date(2026, 5, 15), lt: new Date(2026, 5, 16) },
    })
  })

  it('has a rate even when nobody is enrolled', async () => {
    const { body } = await ask(attendance, { eventId: '3', date: '2026-06-15' })
    expect(body.summary).toEqual({ total: 0, checkedIn: 0, notCheckedIn: 0, percentage: 0 })
  })
})
