import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findMany, requireRole, getActiveEvent } = vi.hoisted(() => ({
  findMany: vi.fn(),
  requireRole: vi.fn(),
  getActiveEvent: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ prisma: { attendance: { findMany } } }))
vi.mock('@/lib/auth', () => ({ requireRole }))
vi.mock('@/lib/event', () => ({ getActiveEvent }))

import { GET } from '@/app/attendance/export/route'
import { ForbiddenError, NotFoundError } from '@/lib/errors'

const ask = (params: Record<string, string> = {}) =>
  GET(new Request(`http://localhost/attendance/export?${new URLSearchParams(params)}`))

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  getActiveEvent.mockResolvedValue({ id: 3 })
  findMany.mockResolvedValue([])
})

describe('the attendance spreadsheet', () => {
  it('has a row for each check-in, with names made safe', async () => {
    const student = { name: '=cmd("x"), Ada', category: 'Youth', size: 'YM' }
    findMany.mockResolvedValue([{ id: 41, studentId: 7, date: new Date('2026-06-15T14:05:00Z'), student }])
    const response = await ask({ date: '2026-06-15' })
    expect((await response.text()).split(/\r?\n/).slice(0, 2)).toEqual([
      'Name,Category,Size,Checked In At,Student ID,Attendance ID',
      `"'=cmd(""x""), Ada",Youth,YM,2026-06-15T14:05:00.000Z,7,41`,
    ])
    expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="attendance_2026-06-15.csv"')
  })

  it('uses the filters of the page it came from', async () => {
    await ask({ date: '2026-06-15', q: 'mae', category: 'Youth' })
    expect(findMany.mock.calls[0][0].where).toEqual({
      eventId: 3,
      date: { gte: new Date(2026, 5, 15), lt: new Date(2026, 5, 16) },
      student: { name: { contains: 'mae', mode: 'insensitive' }, category: 'Youth' },
    })
  })

  it('refuses a day that is not one, without asking the database', async () => {
    expect((await ask({ date: 'x"\r\nSet-Cookie: a=b' })).status).toBe(400)
    expect(findMany).not.toHaveBeenCalled()
  })

  it.each([
    ['somebody who is not staff', () => requireRole.mockRejectedValue(new ForbiddenError('Forbidden')), 403],
    ['no active event', () => getActiveEvent.mockRejectedValue(new NotFoundError('No active event found.')), 404],
  ])('answers %s with the right status', async (_, arrange, status) => {
    arrange()
    expect((await ask()).status).toBe(status)
    expect(findMany).not.toHaveBeenCalled()
  })

  it('does not pass on what the database said', async () => {
    findMany.mockRejectedValue(new Error('timeout at db.internal'))
    const response = await ask()
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('db.internal')
  })
})
