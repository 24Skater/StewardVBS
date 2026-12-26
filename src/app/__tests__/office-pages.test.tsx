import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prisma: {
    student: { findMany: vi.fn(), count: vi.fn() },
    studentEvent: { count: vi.fn() },
    teacher: { findMany: vi.fn() },
    attendance: { findMany: vi.fn(), count: vi.fn() },
    scheduleSession: { findMany: vi.fn(), count: vi.fn() },
  },
  role: { current: 'ADMIN' },
  session: vi.fn(),
  getActiveEvent: vi.fn(),
  getCategories: vi.fn(),
  getSettings: vi.fn(),
  needsSetup: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/auth', () => {
  const signedIn = async () => ({ user: { id: 'u1', role: mocks.role.current } })
  return { requireRole: signedIn, requireAuth: signedIn, getSession: mocks.session }
})
vi.mock('@/lib/event', () => ({ getActiveEvent: mocks.getActiveEvent }))
vi.mock('@/lib/categories', () => ({ getCategories: mocks.getCategories }))
vi.mock('@/lib/settings', () => ({ getSettings: mocks.getSettings }))
vi.mock('@/lib/setup', () => ({ needsSetup: mocks.needsSetup }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

import SubscriptionPage from '@/app/billing/required/page'
import Dashboard from '@/app/dashboard/page'
import ErrorPage from '@/app/error'
import Home from '@/app/page'
import AttendanceReportPage from '@/app/reports/attendance/page'
import EnrollmentReportPage from '@/app/reports/enrollment/page'
import ReportsPage from '@/app/reports/page'
import ScheduleReportPage from '@/app/reports/schedule/page'
import { wordsFor } from '@/app/reports/students/fields'
import StudentReportPage from '@/app/reports/students/page'
import { fieldNames, html, inZone, text } from '@/test/pages'

const { prisma } = mocks
const EVENT = {
  id: 3,
  year: 2026,
  theme: 'True North',
  startDate: new Date('2026-06-15'),
  endDate: new Date('2026-06-19'),
}
const NO_EVENT = new Error('No active event found.')

/** The spreadsheet a report offers, as text. */
const spreadsheet = (page: string) => {
  const [, address] = page.match(/href="(data:text\/csv[^"]*)"/) ?? []
  const words = decodeURIComponent(address.slice(address.indexOf(',') + 1).replace(/&#x27;/g, "'"))
  return words.replace(/^\uFEFF/, '')
}
/** Every counted number on a page, by its name. */
const stats = (page: string) =>
  Object.fromEntries(
    [...page.matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*>([^<]*)</g)].map(([, label, value]) => [
      label.replace(/<[^>]*>/g, ''),
      value,
    ])
  )

beforeEach(() => {
  vi.clearAllMocks()
  Object.values(prisma).forEach((table) =>
    Object.entries(table).forEach(([name, call]) => call.mockResolvedValue(name === 'findMany' ? [] : 0))
  )
  mocks.role.current = 'ADMIN'
  mocks.session.mockResolvedValue({ user: { id: 'u1' } })
  mocks.getActiveEvent.mockResolvedValue(EVENT)
  mocks.getCategories.mockResolvedValue([])
  mocks.needsSetup.mockResolvedValue(false)
})

describe('without an active event', () => {
  it.each([
    ['Dashboard', Dashboard],
    ['Reports', ReportsPage],
    ['Student List Report', StudentReportPage],
    ['Attendance Report', AttendanceReportPage],
    ['Enrollment Report', EnrollmentReportPage],
    ['Schedule Report', ScheduleReportPage],
  ])('%s says so under its own title', async (title, Page) => {
    mocks.getActiveEvent.mockRejectedValue(NO_EVENT)
    const page = html(await Page())
    expect(page).toMatch(new RegExp(`<h1[^>]*>${title}</h1>`))
    expect(page).toContain('No active event found.')
  })

  it.each([
    ['Dashboard', Dashboard, prisma.student.findMany],
    ['Reports', ReportsPage, prisma.attendance.count],
    ['Attendance Report', AttendanceReportPage, prisma.attendance.findMany],
    ['Enrollment Report', EnrollmentReportPage, prisma.student.findMany],
    ['Schedule Report', ScheduleReportPage, prisma.scheduleSession.findMany],
  ])('is not what %s blames when the database fails', async (_, Page, call) => {
    call.mockRejectedValue(new Error('connection refused at 10.0.0.4'))
    await expect(Page()).rejects.toThrow('connection refused')
  })
})

describe('the dashboard', () => {
  const child = (id: number, category: string, dateOfBirth: Date | null = null) => ({
    id,
    name: `Child ${id}`,
    category,
    dateOfBirth,
    createdAt: new Date(2026, 5, 1),
  })
  const bornYearsAgo = (years: number) => new Date(Date.UTC(new Date().getFullYear() - years, 0, 1))

  it('counts today, the event, and who has paid', async () => {
    prisma.student.findMany.mockResolvedValue([child(1, 'Youth'), child(2, 'Youth'), child(3, 'Kids')])
    prisma.student.count.mockResolvedValue(2)
    prisma.attendance.count.mockImplementation(async ({ where }) => (where.date ? 1 : 9))
    const page = html(await Dashboard())
    expect(stats(page)).toMatchObject({ 'Checked In Today': '1', 'Students Enrolled': '3', Paid: '2', 'Not Paid': '1' })
    expect(page).toContain('9 across the event')
    expect(page).toContain('67% of students')
  })

  it('counts nobody without dividing by nobody', async () => {
    const page = html(await Dashboard())
    expect(page).toContain('0% of students')
    expect(page).not.toContain('NaN')
  })

  it("looks only at this event's children, for teachers too", async () => {
    await Dashboard()
    const enrolled = { events: { some: { eventId: 3 } } }
    expect(prisma.student.findMany.mock.calls[0][0].where).toEqual(enrolled)
    expect(prisma.student.count.mock.calls[0][0].where).toEqual({ ...enrolled, payments: { some: { eventId: 3 } } })
    expect(prisma.teacher.findMany.mock.calls[0][0].select._count.select.students.where).toEqual({ student: enrolled })
  })

  it('counts each category, including an empty one, in its own colour', async () => {
    mocks.getCategories.mockResolvedValue([
      { name: 'Youth', color: '#1D4ED8' },
      { name: 'Kids', color: null },
    ])
    prisma.student.findMany.mockResolvedValue([child(1, 'Youth')])
    const page = html(await Dashboard())
    expect(stats(page)).toMatchObject({ Youth: '1', Kids: '0' })
    expect(page.match(/background-color:#1D4ED8/g)).toHaveLength(1)
  })

  it('puts each child in one age group, and says when an age is not known', async () => {
    prisma.student.findMany.mockResolvedValue([
      child(1, 'Youth', bornYearsAgo(4)),
      child(2, 'Youth', bornYearsAgo(5)),
      child(3, 'Youth', bornYearsAgo(6)),
      child(4, 'Youth', bornYearsAgo(15)),
      child(5, 'Youth'),
    ])
    const { '4 and under': youngest, '5-6': next, '7-8': nobody, '13 and over': oldest, Unknown } = stats(html(await Dashboard()))
    expect([youngest, next, nobody, oldest, Unknown]).toEqual(['1', '2', undefined, '1', '1'])
  })

  it('shows the busiest teachers first, and only five', async () => {
    const teachers = [1, 9, 3, 7, 5, 2].map((students) => ({ name: `T${students}`, _count: { students } }))
    prisma.teacher.findMany.mockResolvedValue(teachers)
    expect(text(await Dashboard()).match(/T\d/g)).toEqual(['T9', 'T7', 'T5', 'T3', 'T2'])
  })

  it('names only the five newest children', async () => {
    prisma.student.findMany.mockResolvedValue([1, 2, 3, 4, 5, 6].map((id) => child(id, 'Youth')))
    expect(text(await Dashboard()).match(/Child \d/g)).toHaveLength(5)
  })

  it.each([
    ['ADMIN', ['/checkin', '/students/new', '/attendance', '/students', '/reports/enrollment', '/admin/teachers']],
    ['STAFF', ['/checkin', '/students/new', '/attendance', '/students', '/reports/enrollment']],
    ['VIEWER', []],
  ])('offers %s only what they may open', async (role, expected) => {
    mocks.role.current = role
    const links = [...html(await Dashboard()).matchAll(/href="([^"]*)"/g)].map(([, href]) => href)
    expect(links).toEqual(expected)
  })
})

describe('the list of reports', () => {
  it('links to each one, and says how much is in it', async () => {
    prisma.studentEvent.count.mockResolvedValue(40)
    prisma.attendance.count.mockResolvedValue(120)
    prisma.scheduleSession.count.mockResolvedValue(1)
    const page = await ReportsPage()
    for (const name of ['students', 'attendance', 'enrollment', 'schedule']) {
      expect(html(page)).toContain(`href="/reports/${name}"`)
    }
    expect(text(page)).toContain('40 students')
    expect(text(page)).toContain('120 check-ins')
    expect(text(page)).toMatch(/1 session /)
  })
})

describe('the schedule report', () => {
  const session = (id: number, day: number, hour: number, over = {}) => ({
    id,
    title: `Session ${id}`,
    start: new Date(2026, 5, day, hour),
    end: new Date(2026, 5, day, hour + 1),
    location: 'Main hall',
    group: null,
    ...over,
  })

  it('keeps an evening session on the day it happens', () =>
    inZone('America/Los_Angeles', async () => {
      prisma.scheduleSession.findMany.mockResolvedValue([session(1, 15, 9), session(2, 15, 19), session(3, 16, 9)])
      const page = html(await ScheduleReportPage())
      const days = [...page.matchAll(/<h2[^>]*>([^<]*)</g)].map(([, day]) => day)
      expect(days).toEqual(['Monday, June 15, 2026', 'Tuesday, June 16, 2026'])
    }))

  it('exports every session, with commas and formulas made safe', async () => {
    prisma.scheduleSession.findMany.mockResolvedValue([
      session(1, 15, 9, { title: 'Songs, "loud"', location: '=HYPERLINK("x")', group: 'Youth' }),
      session(2, 15, 10),
    ])
    const [heading, first, second] = spreadsheet(html(await ScheduleReportPage())).split(/\r?\n/)
    expect(heading.replace(/"/g, '')).toBe('Date,Time,Title,Location,Group')
    expect(first).toContain('"Songs, ""loud"""')
    expect(first).toContain("'=HYPERLINK")
    expect(first).toContain('2026-06-15')
    expect(second).toMatch(/All"?$/)
  })

  it('calls a session for every group All, however that was stored', async () => {
    prisma.scheduleSession.findMany.mockResolvedValue([session(1, 15, 9, { group: '' })])
    const page = await ScheduleReportPage()
    expect(text(page)).toMatch(/Session 1 Main hall All/)
    expect(spreadsheet(html(page))).toMatch(/,All\s*$/)
  })

  it('offers no empty spreadsheet', async () => {
    const page = await ScheduleReportPage()
    expect(html(page)).not.toContain('data:text/csv')
    expect(text(page)).toContain('No sessions yet')
  })
})

describe('the enrollment report', () => {
  const enrolled = (id: number, over = {}) => ({
    id,
    name: `Child ${id}`,
    category: 'Youth',
    createdAt: new Date(2026, 5, 1),
    parentName: null,
    emergencyContact: null,
    _count: { payments: 0, parents: 0, emergencyContacts: 0 },
    ...over,
  })
  const COMPLETE = { _count: { payments: 1, parents: 1, emergencyContacts: 1 } }

  it('counts what is missing', async () => {
    prisma.student.findMany.mockResolvedValue([
      enrolled(1, COMPLETE),
      enrolled(2),
      enrolled(3, { _count: { payments: 1, parents: 0, emergencyContacts: 1 } }),
    ])
    expect(stats(html(await EnrollmentReportPage()))).toEqual({
      Enrolled: '3',
      'Not Paid': '1',
      'No Parent Listed': '2',
      'No Emergency Contact': '1',
    })
  })

  it('accepts the contacts typed on older records', async () => {
    prisma.student.findMany.mockResolvedValue([
      enrolled(1, { parentName: 'Ann', emergencyContact: 'Bo', _count: { payments: 1, parents: 0, emergencyContacts: 0 } }),
    ])
    expect(text(await EnrollmentReportPage())).toContain('Child 1 Youth Complete')
  })

  it('names what each child is missing, in words', async () => {
    prisma.student.findMany.mockResolvedValue([enrolled(2)])
    expect(text(await EnrollmentReportPage())).toContain('Child 2 Youth Payment Parent Emergency contact')
  })

  it('exports the same answer', async () => {
    prisma.student.findMany.mockResolvedValue([enrolled(1, COMPLETE), enrolled(2)])
    const [, first, second] = spreadsheet(html(await EnrollmentReportPage()))
      .replace(/"/g, '')
      .split(/\r?\n/)
    expect(first).toMatch(/^Child 1,Youth,Yes,Yes,Yes,Complete,/)
    expect(second).toMatch(/^Child 2,Youth,No,No,No,Incomplete,/)
  })
})

describe('the report builders', () => {
  beforeEach(() => {
    // The same name can be shared by every event and belong to this one too.
    mocks.getCategories.mockResolvedValue([{ name: 'Youth' }, { name: 'Kids' }, { name: 'Youth' }])
  })
  const options = (page: string) => [...page.matchAll(/<option[^>]*>([^<]*)</g)].map(([, words]) => words)

  it('offer each category once, including the ones shared by every event', async () => {
    expect(mocks.getCategories).not.toHaveBeenCalled()
    expect(options(html(await AttendanceReportPage()))).toEqual([
      'All categories', 'Youth', 'Kids', 'Everybody', 'Present only', 'Absent only',
    ])
    expect(mocks.getCategories).toHaveBeenCalledWith(3)
  })

  it('offer the teachers by name', async () => {
    prisma.teacher.findMany.mockResolvedValue([{ id: 4, name: 'Pat Doe' }])
    const page = html(await StudentReportPage())
    expect(options(page)).toEqual(['All categories', 'Youth', 'Kids', 'All teachers', 'Pat Doe'])
    expect(fieldNames(page)).toEqual(['category', 'teacher'])
  })

  it('start with the usual details ticked', async () => {
    const page = html(await StudentReportPage())
    expect(page.match(/type="checkbox"/g)).toHaveLength(18)
    expect(page.match(/type="checkbox"[^>]* checked=""/g)).toHaveLength(3)
  })

  it('offer each day with check-ins once, newest first, by its own name', () =>
    inZone('America/Los_Angeles', async () => {
      const at = (day: number, hour: number) => ({ date: new Date(2026, 5, day, hour) })
      prisma.attendance.findMany.mockResolvedValue([at(16, 20), at(16, 9), at(15, 9)])
      const page = html(await AttendanceReportPage())
      const days = [...page.matchAll(/aria-pressed="(\w+)"[^>]*>(.*?)<\/button>/g)].map(([, pressed, name]) => [
        name.replace(/<[^>]*>/g, ''),
        pressed,
      ])
      expect(days).toEqual([
        ['Tue, Jun 16', 'true'],
        ['Mon, Jun 15', 'false'],
      ])
      expect(page).toMatch(/type="date"[^>]*value="2026-06-16"/)
    }))
})

describe('what a report writes in a cell', () => {
  it.each([
    ['name', 'Ada', 'Ada'],
    ['allergies', null, ''],
    ['grade', undefined, ''],
    ['age', 0, '0'],
    ['attendanceCount', 0, '0'],
    ['paymentStatus', 'paid', 'Paid'],
    ['paymentStatus', 'unpaid', 'Not paid'],
  ])('%s %j is %j', (key, value, expected) => {
    expect(wordsFor(key, value)).toBe(expected)
  })

  it('a birthday is the day that was typed', () =>
    inZone('America/Los_Angeles', () => {
      expect(wordsFor('dateOfBirth', '2017-05-01T00:00:00.000Z')).toBe('5/1/2017')
    }))
})

describe('the home page', () => {
  const show = (over = {}) => {
    mocks.getSettings.mockResolvedValue({ siteName: 'Grace VBS', googleFormsEnabled: false, ...over })
    return Home()
  }
  const FORM = { googleFormsEnabled: true, googleFormsUrl: 'https://forms.gle/abc' }
  const CONTACT = { churchPhone: '555-0100', churchEmail: 'office@grace.example.org' }

  it('goes to setup while nobody runs the church', async () => {
    mocks.needsSetup.mockResolvedValue(true)
    await expect(show()).rejects.toThrow('redirect /setup')
  })

  it("speaks for the church, in the church's words", async () => {
    const page = await show({
      churchName: 'Grace Church',
      tagline: 'A week to remember',
      welcomeMessage: 'All children welcome',
      logoUrl: '/logo.png',
    })
    expect(html(page)).toMatch(/<h1[^>]*>Grace VBS<\/h1>/)
    expect(html(page)).toContain('src="/logo.png"')
    expect(text(page)).toContain('Grace Church presents')
    expect(text(page)).toContain('A week to remember')
    expect(text(page)).toContain('All children welcome')
  })

  it('tells parents when it is', async () => {
    expect(text(await show())).toContain('True North June 15 – June 19, 2026')
  })

  it('manages without a theme or dates', async () => {
    mocks.getActiveEvent.mockResolvedValue({ ...EVENT, theme: null, startDate: null, endDate: null })
    expect(text(await show())).toContain('Vacation Bible School 2026 2026')
  })

  it('says dates are coming when there is no event', async () => {
    mocks.getActiveEvent.mockRejectedValue(NO_EVENT)
    const page = text(await show(CONTACT))
    expect(page).toContain('Dates coming soon')
    expect(page).toContain('Questions? Contact us:')
    expect(page).not.toContain('No active event')
  })

  it('sends parents to the form, safely, in a new tab', async () => {
    const page = html(await show({ ...FORM, ...CONTACT }))
    expect(page).toMatch(/<a[^>]*href="https:\/\/forms.gle\/abc"[^>]*rel="noopener noreferrer"/)
    expect(page).toContain('opens in a new tab')
    expect(page).not.toContain('contact us')
  })

  it.each([
    ['the form is turned off', { ...FORM, googleFormsEnabled: false }],
    ['the form has no address', { ...FORM, googleFormsUrl: null }],
  ])('gives the church phone and email when %s', async (_, over) => {
    const page = html(await show({ ...over, ...CONTACT }))
    expect(page).not.toContain('Register Now')
    expect(page).toContain('href="tel:555-0100"')
    expect(page).toContain('href="mailto:office@grace.example.org"')
  })

  it('promises no contact when there is none to give', async () => {
    expect(text(await show())).not.toMatch(/contact us/i)
  })

  it.each([
    ['a visitor', null, 'Staff Sign In', '/auth/signin'],
    ['a member', { user: { id: 'u1' } }, 'Go to Dashboard', '/dashboard'],
  ])('offers %s the right way in', async (_, session, label, href) => {
    mocks.session.mockResolvedValue(session)
    expect(html(await show())).toMatch(new RegExp(`href="${href}"[^>]*>${label}<`))
  })

  it('says nothing about software, only about the church', async () => {
    expect(text(await show())).not.toMatch(/feature|manage|streamline|get started/i)
  })
})

describe('when something goes wrong', () => {
  it('shows a reference, and never the error itself', () => {
    const error = Object.assign(new Error('password=hunter2 at db.internal'), { digest: '1234567' })
    const page = text(<ErrorPage error={error} reset={vi.fn()} />)
    expect(page).toContain('Reference: 1234567')
    expect(page).not.toContain('hunter2')
    expect(page).toContain('Try again')
  })

  it.each([
    ['the error page', () => <ErrorPage error={new Error('x')} reset={vi.fn()} />],
    ['the subscription page', () => <SubscriptionPage />],
  ])('%s adds no second <main> to the one around it, and keeps its links', (_, page) => {
    expect(html(page())).not.toContain('<main')
    expect(html(page()).match(/<h1/g)).toHaveLength(1)
    expect(html(page())).toMatch(/<a[^>]*href="/)
  })
})
