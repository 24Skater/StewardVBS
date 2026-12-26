import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prisma: {
    student: { findMany: vi.fn(), count: vi.fn() },
    attendance: { findMany: vi.fn() },
  },
  getActiveEvent: vi.fn(),
  requireRole: vi.fn(),
  checkInById: vi.fn(),
  undoAttendance: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/auth', () => ({ requireRole: mocks.requireRole }))
vi.mock('@/lib/event', () => ({ getActiveEvent: mocks.getActiveEvent }))
vi.mock('@/lib/categories', () => ({
  getCategories: async () => [
    { id: 1, name: 'Youth' },
    { id: 2, name: 'Jovenes' },
  ],
}))
vi.mock('@/app/checkin/actions', () => ({ checkInById: mocks.checkInById }))
vi.mock('@/app/attendance/actions', () => ({ undoAttendance: mocks.undoAttendance }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

import AttendancePage from '@/app/attendance/page'
import CheckInPage from '@/app/checkin/page'
import StudentsPage from '@/app/students/page'
import { aStudent, html, text } from '@/test/pages'

const { prisma } = mocks
const LONG_ALLERGY =
  'Tree nuts, peanuts, sesame and shellfish. Carries two EpiPens in the red pouch; call 911 first, then the parents.'

const search = <T extends object>(params: T) => ({ searchParams: Promise.resolve(params) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getActiveEvent.mockResolvedValue({ id: 3, year: 2026 })
  mocks.requireRole.mockResolvedValue({ user: { id: 'u1' } })
})

describe('every roster page', () => {
  it.each([
    ['check-in', () => CheckInPage(search({}))],
    ['attendance', () => AttendancePage(search({}))],
    ['students', () => StudentsPage(search({}))],
  ])('%s refuses somebody who is not staff, before reading any child', async (_, open) => {
    mocks.requireRole.mockRejectedValue(new Error('Forbidden'))

    await expect(open()).rejects.toThrow('Forbidden')
    expect(mocks.requireRole).toHaveBeenCalledWith('STAFF')
    expect(prisma.student.findMany).not.toHaveBeenCalled()
    expect(prisma.attendance.findMany).not.toHaveBeenCalled()
  })

  it.each([
    ['check-in', () => CheckInPage(search({})), 'Check-In'],
    ['attendance', () => AttendancePage(search({})), 'Attendance'],
  ])('%s explains itself when no event is active', async (_, open, title) => {
    mocks.getActiveEvent.mockRejectedValue(new Error('No active event found'))

    const words = text(await open())

    expect(words).toContain(title)
    expect(words).toContain('No active event found')
  })
})

describe('check-in', () => {
  const child = (over: object = {}) => ({ ...aStudent(), attendances: [], ...over })
  const open = async (students: object[], params = { q: 'mae' }) => {
    prisma.student.findMany.mockResolvedValue(students)
    return CheckInPage(search(params))
  }

  it.each([{}, { q: 'm' }, { q: '   ' }])('loads nobody for %j, and says how to search', async (params) => {
    const page = await CheckInPage(search(params))

    expect(prisma.student.findMany).not.toHaveBeenCalled()
    expect(text(page)).toContain('Search by name (2+ characters)')
  })

  it('shows an allergy in full, with nothing cut off or left to a hover', async () => {
    const page = await open([child({ allergies: LONG_ALLERGY })])

    expect(text(page)).toContain(LONG_ALLERGY)
    expect(text(page)).toContain('⚠ Alert')
    expect(html(page)).not.toMatch(/\btruncate\b|line-clamp|text-ellipsis|title=/)
  })

  it('shows allergies and medical notes as two separate lines', async () => {
    const page = html(await open([child({ allergies: 'Peanuts', medicalNotes: 'Asthma' })]))

    expect(page).toMatch(/<p[^>]*>Peanuts<\/p><p[^>]*>Asthma<\/p>/)
  })

  it('shows no alert for a child without one', async () => {
    expect(text(await open([child()]))).not.toContain('Alert')
  })

  it("shows O'Brien as O'Brien, and still cannot be tricked into running a script", async () => {
    const page = await open([child(), child({ id: 8, name: '<script>alert(1)</script>' })])

    expect(text(page)).toContain("Maeve O'Brien")
    expect(html(page)).not.toContain('<script>')
  })

  it('names the child on each button, so a list of buttons makes sense when heard', async () => {
    const page = html(await open([child()]))

    expect(page).toMatch(/<button[^>]*h-12[^>]*>Check In<span class="sr-only"> Maeve/)
  })

  it('keeps the alert but removes the button once the child is in', async () => {
    const page = await open([child({ attendances: [{ id: 1 }], allergies: 'Peanuts' })])

    expect(text(page)).toContain('Present')
    expect(text(page)).toContain('Peanuts')
    expect(html(page)).not.toContain('type="submit"')
  })

  it('says so when nobody matches', async () => {
    expect(text(await open([]))).toContain('No students match your search.')
  })

  it('looks only at children enrolled in the active event', async () => {
    await open([], { q: 'mae' })

    expect(prisma.student.findMany.mock.calls[0][0].where).toMatchObject({
      events: { some: { eventId: 3 } },
      name: { contains: 'mae' },
    })
  })
})

describe('attendance', () => {
  const record = (id: number, category: string) => ({
    id,
    date: new Date('2026-06-02T14:05:00Z'),
    student: { id: 7, name: "Maeve O'Brien", category, size: 'YM' },
  })
  const open = async (records: object[], params = {}) => {
    prisma.attendance.findMany.mockResolvedValue(records)
    return AttendancePage(search(params))
  }

  it('counts everyone, and each category, including the empty ones', async () => {
    const page = html(await open([record(1, 'Youth'), record(2, 'Youth')]))
    const counts = [...page.matchAll(/<dt[^>]*>([^<]*)<\/dt><dd[^>]*>(\d+)</g)].map(([, label, n]) => [label, n])

    expect(counts).toEqual([
      ['Present', '2'],
      ['Youth', '2'],
      ['Jovenes', '0'],
    ])
  })

  it('exports with the filters in use, as a download rather than a page', async () => {
    const page = html(await open([], { date: '2026-06-02', q: 'mae', category: 'Youth' }))

    expect(page).toMatch(/<a[^>]*href="\/attendance\/export\?date=2026-06-02&amp;q=mae&amp;category=Youth"/)
    expect(page).toMatch(/<a[^>]* download=""/)
  })

  it('sends Undo the record and the day being viewed', async () => {
    const page = html(await open([record(41, 'Youth')], { date: '2026-06-02' }))

    expect(page).toContain('<input type="hidden" name="id" value="41"/>')
    expect(page).toContain('<input type="hidden" name="date" value="2026-06-02"/>')
    expect(page).toMatch(/Undo<span class="sr-only"> check-in for Maeve/)
  })

  it('says so when nobody was there', async () => {
    expect(text(await open([]))).toContain('No attendance records with current filters.')
  })
})

describe('students', () => {
  const listed = (id: number) => ({
    ...aStudent({ id }),
    _count: { events: 2, attendances: 4 },
  })
  const open = async (total: number, params = {}, students = [listed(7)]) => {
    prisma.student.findMany.mockResolvedValueOnce([{ size: 'YM' }]).mockResolvedValueOnce(students)
    prisma.student.count.mockResolvedValue(total)
    return StudentsPage(search(params))
  }

  it('links each name to the profile', async () => {
    const page = await open(1)

    expect(html(page)).toContain('href="/students/7"')
    expect(text(page)).toContain("Maeve O'Brien")
  })

  it('puts no button inside a link', async () => {
    expect(html(await open(120))).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>).)*<button/)
  })

  it('has no page links when everyone fits on one page', async () => {
    expect(html(await open(1))).not.toContain('aria-label="Pages"')
  })

  it('shows page links at every width, and keeps the filters', async () => {
    const page = html(await open(120, { q: 'mae', page: '2' }, [listed(1), listed(2)]))
    const pages = page.slice(page.indexOf('aria-label="Pages"'))

    expect(pages).toContain('Showing 51 to 52 of 120')
    expect(pages).toContain('href="/students?q=mae&amp;page=1"')
    expect(pages).toContain('href="/students?q=mae&amp;page=3"')
    expect(pages).not.toContain('hidden')
  })

  it('leads back from a page past the end', async () => {
    const page = html(await open(120, { page: '9' }, []))

    expect(page).toContain('Page 9 of 3')
    expect(page).toContain('href="/students?page=3"')
    expect(page).not.toContain('>Next<')
  })

  it('offers to add a student when nobody matches', async () => {
    expect(text(await open(0, {}, []))).toContain('No students found. Add a student')
  })
})
