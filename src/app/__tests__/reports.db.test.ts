import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { PrismaClient } from '@prisma/client'

/** The real database, because a filter on a column that is not there only fails there. */
const url = process.env.TEST_DATABASE_URL
const db = vi.hoisted(() => ({ client: undefined as unknown }))
vi.mock('@/lib/auth', () => ({ requireRole: async () => ({ user: { id: 'u1' } }) }))
vi.mock('@/lib/prisma', () => ({
  get prisma() {
    return db.client
  },
}))

import { GET as attendanceReport } from '@/app/api/reports/attendance/route'
import { GET as studentReport } from '@/app/api/reports/students/route'

const RUN = `reports-${Date.now()}`
const DAY = '2026-06-15'

describe.skipIf(!url)('the reports', () => {
  const prisma = new PrismaClient({ datasourceUrl: url })
  let orgId: string
  let eventId: number
  let teacherId: number

  const ask = async (route: typeof studentReport, path: string, params: Record<string, string>) => {
    const query = new URLSearchParams({ eventId: String(eventId), ...params })
    const response = await route(new NextRequest(`http://localhost/api/reports/${path}?${query}`))
    return { status: response.status, body: await response.json() }
  }
  const names = (body: { students: { name: string }[] }) => body.students.map((student) => student.name)

  beforeAll(async () => {
    db.client = prisma
    orgId = (await prisma.org.create({ data: { id: RUN, slug: RUN, name: RUN } })).id
    const event = await prisma.event.create({ data: { orgId, year: 2026 } })
    const lastYear = await prisma.event.create({ data: { orgId, year: 2025 } })
    eventId = event.id
    teacherId = (await prisma.teacher.create({ data: { orgId, name: 'Pat' } })).id

    const add = (name: string, category: string, enrolledIn: number, more = {}) =>
      prisma.student.create({
        data: { orgId, name, category, size: 'YM', events: { create: { orgId, eventId: enrolledIn } }, ...more },
      })
    await add('Ada', 'Youth', eventId, {
      dateOfBirth: new Date('2017-05-01'),
      attendances: { create: { orgId, eventId, date: new Date(`${DAY}T09:30`) } },
      teachers: { create: { orgId, teacherId } },
    })
    await add('Ben', 'Kids', eventId, { attendances: { create: { orgId, eventId, date: new Date('2026-06-16T09:30') } } })
    await add('Only last year', 'Youth', lastYear.id)
  })

  afterAll(async () => {
    await prisma.org.deleteMany({ where: { slug: RUN } })
    await prisma.$disconnect()
  })

  it('lists the children enrolled in this event, and nobody from last year', async () => {
    const { status, body } = await ask(studentReport, 'students', { fields: 'name' })
    expect(status).toBe(200)
    expect(names(body)).toEqual(['Ben', 'Ada'])
  })

  it('filters students by category and by teacher', async () => {
    expect(names((await ask(studentReport, 'students', { category: 'Kids' })).body)).toEqual(['Ben'])
    const taught = (await ask(studentReport, 'students', { teacherId: String(teacherId) })).body
    expect(names(taught)).toEqual(['Ada'])
    expect(taught.filters.teacher).toBe('Pat')
  })

  it('counts who came on the day asked for', async () => {
    const { status, body } = await ask(attendanceReport, 'attendance', { date: DAY })
    expect(status).toBe(200)
    expect(body.summary).toEqual({ total: 2, checkedIn: 1, notCheckedIn: 1, percentage: 50 })
    expect(body.students.find((student: { checkedIn: boolean }) => student.checkedIn).name).toBe('Ada')
  })

  it('filters attendance by category', async () => {
    const { body } = await ask(attendanceReport, 'attendance', { date: DAY, category: 'Kids' })
    expect(body.summary).toMatchObject({ total: 1, checkedIn: 0 })
  })

  it.each([{ date: 'yesterday' }, { date: '' }])('refuses the date %j', async (params) => {
    expect((await ask(attendanceReport, 'attendance', params)).status).toBe(400)
  })
})
