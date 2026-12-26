/** The pages for somebody not signed in: each wears the church's branding and stands on its own. */
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { settings, setup, pending } = vi.hoisted(() => ({
  settings: vi.fn(),
  setup: vi.fn(),
  pending: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
  useRouter: () => ({}),
  useParams: () => ({ token: 't' }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => path.current,
}))
const path = { current: '/auth/signin' }
vi.mock('next-auth/react', () => ({ signIn: vi.fn(), signOut: vi.fn(), useSession: () => ({ data: null }) }))
vi.mock('@/lib/auth', () => ({ getSession: async () => null, requireRole: async () => ({}) }))
vi.mock('@/lib/setup', () => ({ needsSetup: setup }))
vi.mock('@/lib/settings', () => ({ getSettings: settings }))
vi.mock('@/lib/invitations', () => ({
  getPendingInvitations: pending,
  validateInvitation: async () => ({
    token: 't',
    email: 'ada@example.org',
    role: 'STAFF',
    inviter: { name: null, email: 'pat@example.org' },
  }),
}))

import AuthErrorPage from '@/app/auth/error/page'
import ForgotPasswordPage from '@/app/auth/forgot-password/page'
import InvitationNeededPage from '@/app/auth/invitation-needed/page'
import RegisterPage from '@/app/auth/register/page'
import ResetPasswordPage from '@/app/auth/reset-password/[token]/page'
import SignInPage from '@/app/auth/signin/page'
import VerifyPage from '@/app/auth/verify/page'
import SetupPage from '@/app/setup/page'
import InviteUserPage from '@/app/admin/users/invite/page'
import { BrandingProvider, type BrandingSettings } from '@/components/BrandingProvider'
import Navigation from '@/components/Navigation'
import { html, text } from '@/test/pages'

const LOGO = 'data:image/png;base64,iVBORw=='
const BRANDING = { siteName: 'Grace VBS', logoUrl: LOGO } as BrandingSettings
const branded = (page: ReactNode, over: Partial<BrandingSettings> = {}) => (
  <BrandingProvider settings={{ ...BRANDING, ...over }}>{page}</BrandingProvider>
)
const signInPage = (params = {}) => SignInPage({ searchParams: Promise.resolve(params) })
const errorPage = (error?: string) => AuthErrorPage({ searchParams: Promise.resolve({ error }) })

const PAGES: [string, () => ReactNode | Promise<ReactNode>, string][] = [
  ['sign in', () => signInPage(), 'Sign in'],
  ['error', () => errorPage(), 'We could not sign you in'],
  ['check your email', () => <VerifyPage />, 'Check your email'],
  ['forgot password', () => <ForgotPasswordPage />, 'Reset your password'],
  ['new password', () => <ResetPasswordPage />, 'Set a new password'],
  ['invitation needed', () => InvitationNeededPage(), 'You need an invitation'],
  ['register', () => RegisterPage({ searchParams: Promise.resolve({ token: 't' }) }), 'Join the team'],
  ['first setup', () => (setup.mockResolvedValue(true), SetupPage()), 'Create your admin account'],
]

beforeEach(() => {
  vi.unstubAllEnvs()
  settings.mockReset().mockResolvedValue({ churchName: null, tagline: null, welcomeMessage: null })
  setup.mockReset().mockResolvedValue(false)
  pending.mockReset().mockResolvedValue([])
})

describe('every page for somebody not signed in', () => {
  it.each(PAGES)('%s shows the church name and logo', async (_name, page) => {
    const shown = html(branded(await page()))
    expect(shown).toContain('Grace VBS')
    expect(shown).toContain(`src="${LOGO}"`)
  })

  it.each(PAGES)('%s has one main heading, and leaves the main landmark to the layout', async (_name, page, title) => {
    const shown = html(await page())
    expect([...shown.matchAll(/<h1[^>]*>([^<]*)</g)].map(([, words]) => words)).toEqual([title])
    expect(shown).not.toContain('<main')
  })

  it('draws no broken picture for a church without a logo', async () => {
    expect(html(branded(<VerifyPage />, { logoUrl: null }))).not.toContain('<img')
  })
})

describe('the sign-in page', () => {
  it('shows what the church wrote for it', async () => {
    settings.mockResolvedValue({ churchName: 'Grace Church', tagline: 'Summer of joy', welcomeMessage: 'Glad you are here!' })
    const shown = text(await signInPage())
    expect(shown).toContain('Summer of joy · Grace Church')
    expect(shown).toContain('Glad you are here!')
  })

  it.each([
    ['production', '', '', false],
    ['production', 'smtp.church.test', '', true],
    ['production', '', 'smtp://mail.church.test', true],
    ['development', '', '', true],
  ])('in %s with mail host "%s" and url "%s" offers a link: %s', async (mode, host, url, offered) => {
    vi.stubEnv('NODE_ENV', mode)
    vi.stubEnv('EMAIL_SERVER_HOST', host)
    vi.stubEnv('EMAIL_SERVER', url)
    expect(text(await signInPage()).includes('Emailed link')).toBe(offered)
  })

  it('keeps the link form when it is the only way in, mail or not', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('EMAIL_SERVER_HOST', '')
    vi.stubEnv('EMAIL_SERVER', '')
    vi.stubEnv('ALLOW_LOCAL_PASSWORD_LOGIN', 'false')
    expect(text(await signInPage())).toContain('Email me a link')
  })
})

describe('the error page', () => {
  it.each([
    ['AccessDenied', 'You do not have permission to sign in.'],
    ['Verification', 'That sign-in link has expired or has already been used.'],
    ['Configuration', 'There is a problem with the server configuration.'],
    ['constructor', 'Something went wrong while signing you in.'],
    [undefined, 'Something went wrong while signing you in.'],
  ])('explains %s', async (error, sentence) => {
    expect(text(await errorPage(error))).toContain(sentence)
  })
})

describe('the invitation page', () => {
  it('names who invited somebody by address when they gave no name, and the role', async () => {
    const shown = text(await RegisterPage({ searchParams: Promise.resolve({ token: 't' }) }))
    expect(shown).toMatch(/invited by pat@example\.org to join as STAFF/)
  })
})

describe('the first setup', () => {
  it('is closed once somebody is an administrator', async () => {
    await expect(SetupPage()).rejects.toThrow('redirect /auth/signin')
  })

  it.each([
    ['/setup', false],
    ['/auth/signin', false],
    ['/', true],
  ])('has no app menu to wander off into (%s)', (at, hasMenu) => {
    path.current = at
    expect(html(<Navigation />).includes('Sign In')).toBe(hasMenu)
  })
})

describe('the list of invitations', () => {
  const HOUR = 60 * 60 * 1000
  const waiting = (over = {}) => ({
    id: 'i1',
    email: 'ada@example.org',
    role: 'VIEWER',
    token: 'secret-token',
    expiresAt: new Date(Date.now() + 50 * HOUR),
    inviter: { name: null, email: 'pat@example.org' },
    ...over,
  })

  it.each([
    [50, '2 days left'],
    [25, '1 day left'],
    [23.5, '23 hours left'],
    [1.5, '1 hour left'],
  ])('says how long one has left (%s hours)', async (hours, words) => {
    pending.mockResolvedValue([waiting({ expiresAt: new Date(Date.now() + hours * HOUR) })])
    expect(text(await InviteUserPage())).toContain(words)
  })

  it('says who each button is for, and never sends the link itself to the page', async () => {
    pending.mockResolvedValue([waiting()])
    const page = await InviteUserPage()
    const shown = text(page)
    expect(shown).toMatch(/Send again to ada@example\.org/)
    expect(shown).toMatch(/Cancel the invitation for ada@example\.org/)
    expect(shown).toContain('pat@example.org')
    expect(JSON.stringify(page)).not.toContain('secret-token')
  })

  it('is left out when nobody is waiting', async () => {
    expect(text(await InviteUserPage())).not.toContain('Pending Invitations')
  })
})
