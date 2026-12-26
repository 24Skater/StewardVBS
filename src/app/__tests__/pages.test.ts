import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const { session, students, redirect, invited } = vi.hoisted(() => ({
  invited: vi.fn(),
  session: vi.fn(),
  students: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`)
  }),
}))

vi.mock('next/navigation', () => ({
  redirect,
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}))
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
vi.mock('@/lib/invitations', () => ({ validateInvitation: invited }))
vi.mock('@/lib/event', () => ({ getActiveEvent: async () => ({ id: 'e1', year: 2026, theme: null }) }))
vi.mock('@/lib/prisma', () => {
  const none = { findMany: async () => [], count: async () => 0 }
  return {
    prisma: {
      student: { findMany: students, count: async () => 0 },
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
import MembersOnly from '@/components/MembersOnly'

const INVITATION = { token: 't', email: 'ada@example.org', role: 'STAFF', inviter: { name: 'Pat' } }
const CHILD = { id: 's1', name: 'Miriam Example', category: 'Kids', createdAt: new Date(), dateOfBirth: null }
const as = (role: string) => session.mockResolvedValue({ user: { id: 'u1', role } })

beforeEach(() => {
  redirect.mockClear()
  invited.mockReset().mockResolvedValue(null)
  students.mockReset().mockResolvedValue([CHILD])
})

describe('somebody signed in who does not belong to this church', () => {
  beforeEach(() => session.mockResolvedValue({ user: null }))

  it.each([
    ['register', () => (invited.mockResolvedValue(INVITATION), RegisterPage({ searchParams: Promise.resolve({ token: 't' }) }))],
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

describe('the staff pages', () => {
  const open = () => MembersOnly({ children: 'the page' })

  it.each([
    ['somebody who is no member', { user: null, noMembership: true }, '/auth/invitation-needed'],
    ['a session that went stale', { user: null }, '/auth/signin'],
  ])('send %s to a plain page instead of failing', async (_name, current, to) => {
    session.mockResolvedValue(current)
    await expect(open()).rejects.toThrow(`redirect ${to}`)
  })

  it.each([
    ['a member', { user: { id: 'u1', role: 'VIEWER' } }],
    ['nobody signed in, whom the middleware handles', null],
  ])('are left alone for %s', async (_name, current) => {
    session.mockResolvedValue(current)
    expect(renderToStaticMarkup(await open())).toBe('the page')
  })
})

describe('registering without an invitation', () => {
  it.each([{}, { token: 'used-or-unknown' }])('offers no form, only the page that says to ask (%o)', async (params) => {
    session.mockResolvedValue(null)
    await expect(RegisterPage({ searchParams: Promise.resolve(params) })).rejects.toThrow(
      'redirect /auth/invitation-needed',
    )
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

describe('a provider button that is not connected to the account', () => {
  const page = async () => {
    session.mockResolvedValue(null)
    const searchParams = Promise.resolve({ error: 'OAuthAccountNotLinked' })
    return renderToStaticMarkup(await SignInPage({ searchParams }))
  }

  it.each([
    ['', 'smtp.church.test', 'Use an emailed link or your password instead.'],
    ['', '', 'Use your password instead.'],
    ['false', 'smtp.church.test', 'Use an emailed link instead.'],
    ['false', '', 'Ask your administrator how to sign in.'],
  ])('says what this install offers (passwords "%s", mail "%s")', async (passwords, host, text) => {
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', passwords)
    vi.stubEnv('EMAIL_SERVER_HOST', host)
    vi.stubEnv('EMAIL_SERVER', '')
    expect(await page()).toContain(text)
  })
})

describe('registering with passwords turned off', () => {
  it('offers no password form, and says how to get in', async () => {
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false')
    session.mockResolvedValue(null)
    invited.mockResolvedValue(INVITATION)
    const page = renderToStaticMarkup(await RegisterPage({ searchParams: Promise.resolve({ token: 't' }) }))

    expect(page).not.toContain('type="password"')
    expect(page).toContain('Sign in with your email address')
  })
})


// Read when the page is asked for, so one built image serves any install.
describe('the provider buttons this install has', () => {
  const NAMES = [
    'AUTH0_ISSUER', 'AUTH0_CLIENT_ID', 'AUTH0_CLIENT_SECRET', 'AUTH0_BUTTON_LABEL',
    'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'AZURE_AD_CLIENT_ID', 'AZURE_AD_CLIENT_SECRET',
    'ALLOW_LOCAL_PASSWORD_LOGIN',
  ]
  beforeEach(() => {
    for (const name of NAMES) vi.stubEnv(name, '')
    session.mockResolvedValue(null)
  })
  afterEach(() => vi.unstubAllEnvs())

  const page = async () =>
    renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({}) }))
  const BUTTONS = ['Continue with Steward ID', 'Sign in with Google', 'Sign in with Microsoft']

  it('offers none when none is set up, and the password form', async () => {
    const html = await page()
    for (const button of BUTTONS) expect(html).not.toContain(button)
    expect(html).toContain('type="password"')
  })

  it('offers each one that is set up', async () => {
    for (const name of NAMES.slice(0, -1)) vi.stubEnv(name, name === 'AUTH0_BUTTON_LABEL' ? '' : 'x')
    const html = await page()
    for (const button of BUTTONS) expect(html).toContain(button)
  })

  it('takes the button label set for this install', async () => {
    for (const name of NAMES.slice(0, 3)) vi.stubEnv(name, 'x')
    vi.stubEnv('AUTH0_BUTTON_LABEL', 'Use our church login')
    expect(await page()).toContain('Use our church login')
  })

  it('offers no provider that has an id and no secret', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'x')
    vi.stubEnv('AZURE_AD_CLIENT_ID', 'x')
    const html = await page()
    for (const button of BUTTONS) expect(html).not.toContain(button)
  })

  it('has no password form when passwords are off', async () => {
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false')
    expect(await page()).not.toContain('type="password"')
  })
})
