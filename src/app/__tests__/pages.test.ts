import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const { session, students, redirect } = vi.hoisted(() => ({
  session: vi.fn(),
  students: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`)
  }),
}))

vi.mock('next/navigation', () => ({ redirect }))
vi.mock('@/lib/auth', () => ({
  getSession: session,
  requireAuth: async () => {
    const current = await session()
    if (!current?.user) throw new Error('unauthorized')
    return current
  },
}))
vi.mock('@/lib/setup', () => ({ needsSetup: async () => false }))
vi.mock('@/lib/settings', () => ({ getSettings: async () => ({ siteName: 'VBS' }) }))
vi.mock('@/lib/invitations', () => ({ validateInvitation: async () => null }))
vi.mock('@/lib/event', () => ({ getActiveEvent: async () => ({ id: 'e1', year: 2026, theme: null }) }))
vi.mock('@/lib/prisma', () => {
  const none = { findMany: async () => [], count: async () => 0 }
  return {
    prisma: {
      student: { findMany: students },
      studentCategory: none,
      teacher: none,
      payment: none,
      attendance: none,
    },
  }
})

import Dashboard from '@/app/dashboard/page'
import RegisterPage from '@/app/auth/register/page'
import SignInPage from '@/app/auth/signin/page'

const CHILD = { id: 's1', name: 'Miriam Example', category: 'Kids', createdAt: new Date(), dateOfBirth: null }
const as = (role: string) => session.mockResolvedValue({ user: { id: 'u1', role } })

beforeEach(() => {
  redirect.mockClear()
  students.mockReset().mockResolvedValue([CHILD])
})

describe('somebody signed in who does not belong to this church', () => {
  beforeEach(() => session.mockResolvedValue({ user: null }))

  it.each([
    ['register', () => RegisterPage({ searchParams: Promise.resolve({}) })],
    ['sign-in', () => SignInPage({ searchParams: Promise.resolve({}) })],
  ])('can use the %s page', async (_name, page) => {
    await expect(page()).resolves.toBeTruthy()
    expect(redirect).not.toHaveBeenCalled()
  })

  it('is sent from the dashboard to sign in, not shown an error', async () => {
    await expect(Dashboard()).rejects.toThrow('redirect /auth/signin')
    expect(students).not.toHaveBeenCalled()
  })
})

describe('recently enrolled children', () => {
  it.each(['ADMIN', 'STAFF'])('are named to %s', async (role) => {
    as(role)
    expect(renderToStaticMarkup(await Dashboard())).toContain(CHILD.name)
  })

  it('are not named to a viewer, who may not open their pages', async () => {
    as('VIEWER')
    const page = renderToStaticMarkup(await Dashboard())
    expect(page).not.toContain('Miriam')
    expect(page).not.toContain('/students/s1')
  })
})
