/**
 * What each form for somebody not signed in sends, and what it says when it is
 * refused. `ActionForm` is replaced by one that hands its action to the test.
 */
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type FormProps = {
  action: (form: FormData) => Promise<string | undefined>
  submitLabel: string
  doneHref?: string
  children: ReactNode
}
const { drawn, signIn, router, params } = vi.hoisted(() => ({
  drawn: [] as FormProps[],
  signIn: vi.fn(),
  router: { push: vi.fn(), refresh: vi.fn() },
  params: { search: '' },
}))
vi.mock('@/components/ActionForm', () => ({
  default: (props: FormProps) => {
    drawn.push(props)
    return <form>{props.children}</form>
  },
}))
vi.mock('next-auth/react', () => ({ signIn }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useParams: () => ({ token: 'reset-token' }),
  useSearchParams: () => new URLSearchParams(params.search),
}))

import AcceptForm from '@/app/auth/register/AcceptForm'
import RegisterForm from '@/app/auth/register/RegisterForm'
import ForgotPasswordPage from '@/app/auth/forgot-password/page'
import ResetPasswordPage from '@/app/auth/reset-password/[token]/page'
import SetupForm from '@/app/setup/SetupForm'
import InviteForm from '@/app/admin/users/invite/InviteForm'
import SignInForm from '@/components/SignInForm'
import { fieldNames, formOf, html, text } from '@/test/pages'

const PASSWORD = 'Grace2026ok'
const BOTH = { password: PASSWORD, confirmPassword: PASSWORD }
let fetch: ReturnType<typeof vi.fn>

const answer = (body: unknown, status = 200) => fetch.mockResolvedValueOnce(Response.json(body, { status }))
const sent = () => {
  const [url, { body }] = fetch.mock.calls[0]
  return { url, body: JSON.parse(body) }
}
function formIn(page: ReactNode): FormProps {
  html(page)
  return drawn.at(-1)!
}

beforeEach(() => {
  vi.resetAllMocks()
  drawn.length = 0
  params.search = ''
  fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
})
afterEach(() => vi.unstubAllGlobals())

describe('every form', () => {
  const FORMS: [string, ReactNode, Record<string, string>, string, unknown, string | undefined][] = [
    [
      'joining with an account',
      <AcceptForm key="a" token="t" />,
      { 'existing-password': 'old one' },
      '/api/auth/accept-invite',
      { token: 't', password: 'old one' },
      '/auth/signin?joined=true',
    ],
    [
      'registering',
      <RegisterForm key="r" inviteToken="t" invitedEmail="ada@example.org" />,
      { name: 'Ada', email: 'ada@example.org', ...BOTH },
      '/api/auth/register',
      { name: 'Ada', email: 'ada@example.org', password: PASSWORD, inviteToken: 't' },
      '/auth/signin?registered=true',
    ],
    [
      'asking for a reset link',
      <ForgotPasswordPage key="f" />,
      { email: 'ada@example.org' },
      '/api/auth/forgot-password',
      { email: 'ada@example.org' },
      undefined,
    ],
    [
      'choosing a new password',
      <ResetPasswordPage key="p" />,
      BOTH,
      '/api/auth/reset-password',
      { token: 'reset-token', password: PASSWORD },
      '/auth/signin?message=password-reset',
    ],
    [
      'the first setup',
      <SetupForm key="s" />,
      { name: ' Ada ', email: ' ada@example.org ', ...BOTH },
      '/api/setup',
      { name: 'Ada', email: 'ada@example.org', password: PASSWORD },
      '/auth/signin?setup=complete',
    ],
    [
      'inviting',
      <InviteForm key="i" />,
      { email: 'ada@example.org', role: 'STAFF' },
      '/api/admin/invite',
      { email: 'ada@example.org', role: 'STAFF' },
      undefined,
    ],
  ]

  it.each(FORMS)('%s sends what was typed, then goes on', async (_name, page, typed, url, body, next) => {
    answer({ invitation: { email: 'ada@example.org', inviteUrl: '/x' }, delivery: 'sent' })
    const { action, doneHref } = formIn(page)
    expect(await action(formOf(typed))).toBeUndefined()
    expect(sent()).toEqual({ url, body })
    expect(doneHref).toBe(next)
  })

  it.each(FORMS)('%s shows why it was refused', async (_name, page, typed) => {
    answer({ error: 'Not this time.' }, 400)
    expect(await formIn(page).action(formOf(typed))).toBe('Not this time.')
  })

  it.each(FORMS)('%s has a field for everything it sends, and a label for each', (_name, page, typed) => {
    const shown = html(page)
    expect(fieldNames(shown).toSorted()).toEqual(Object.keys(typed).toSorted())
    for (const name of Object.keys(typed)) {
      expect(shown).toContain(`for="${name}"`)
      expect(shown).toContain(`id="${name}"`)
    }
  })
})

describe('a new password', () => {
  const PAGES: [string, ReactNode][] = [
    ['registering', <RegisterForm key="r" inviteToken="t" invitedEmail="a@example.org" />],
    ['after a reset link', <ResetPasswordPage key="p" />],
    ['at the first setup', <SetupForm key="s" />],
  ]

  it.each(PAGES)('is not sent %s when the two do not match', async (_name, page) => {
    const refusal = await formIn(page).action(formOf({ ...BOTH, confirmPassword: 'Another2026' }))
    expect(refusal).toBe('Passwords do not match')
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(PAGES)('is not sent %s when it is too short', async (_name, page) => {
    const refusal = await formIn(page).action(formOf({ password: 'Short1', confirmPassword: 'Short1' }))
    expect(refusal).toBe('Password must be at least 8 characters')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('says what it needs before it is typed', () => {
    expect(text(<RegisterForm inviteToken="t" invitedEmail="a@example.org" />)).toContain(
      'At least 8 characters with uppercase, lowercase, and a number',
    )
  })
})

describe('registering', () => {
  it('fixes the address the invitation was sent to', () => {
    const shown = html(<RegisterForm inviteToken="t" invitedEmail="ada@example.org" />)
    expect(shown).toMatch(/<input(?=[^>]*name="email")(?=[^>]*readOnly="")(?=[^>]*value="ada@example.org")/i)
  })
})

describe('signing in', () => {
  const WAYS = { google: false, microsoft: false, passwords: true, emailLinks: true }
  const typed = formOf({ email: 'ada@example.org', password: PASSWORD })
  const byPassword = () => formIn(<SignInForm {...WAYS} />).action(typed)
  const byLink = () => formIn(<SignInForm {...WAYS} passwords={false} />).action(typed)

  it('with the right password opens the dashboard', async () => {
    signIn.mockResolvedValue({ ok: true })
    expect(await byPassword()).toBeUndefined()
    expect(signIn).toHaveBeenCalledWith('credentials', { email: 'ada@example.org', password: PASSWORD, redirect: false })
    expect(router.push).toHaveBeenCalledWith('/dashboard')
    expect(router.refresh).toHaveBeenCalled()
  })

  it.each([
    ['a wrong password', () => answer({ locked: false }), 'Invalid email or password'],
    ['a locked account', () => answer({ locked: true }), 'Too many failed attempts. Wait 15 minutes, then try again.'],
    ['too many questions about the lock', () => answer({ error: 'slow down' }, 429), 'Invalid email or password'],
    ['no answer about the lock', () => fetch.mockRejectedValueOnce(new Error('offline')), 'Invalid email or password'],
  ])('with %s says so and stays', async (_name, prepare, sentence) => {
    signIn.mockResolvedValue({ error: 'CredentialsSignin' })
    prepare()
    expect(await byPassword()).toBe(sentence)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('that breaks off does not talk about saving', async () => {
    signIn.mockRejectedValue(new SyntaxError('not JSON'))
    expect(await byPassword()).toBe('Sign in failed. Please try again.')
    expect(await byLink()).toBe('Sign in failed. Please try again.')
  })

  it('without a clear answer does not pretend', async () => {
    signIn.mockResolvedValue(undefined)
    expect(await byPassword()).toBe('Sign in failed. Please try again.')
    expect(router.push).not.toHaveBeenCalled()
  })

  it('asks about the lock only after a failure, not while somebody types', () => {
    html(<SignInForm {...WAYS} />)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('by an emailed link sends no password and stays on the page', async () => {
    signIn.mockResolvedValue({ ok: true })
    expect(await byLink()).toBeUndefined()
    expect(signIn).toHaveBeenCalledWith('email', { email: 'ada@example.org', redirect: false })
    expect(router.push).not.toHaveBeenCalled()
  })

  it('by an emailed link says when it could not be sent', async () => {
    signIn.mockResolvedValue({ error: 'Configuration' })
    expect(await byLink()).toContain('We could not email a sign-in link.')
  })

  it.each([
    [true, true, ['Password', 'Emailed link']],
    [true, false, []],
    [false, true, []],
  ])('offers a choice only when there are two ways (passwords %s, links %s)', (passwords, emailLinks, choices) => {
    const shown = html(<SignInForm {...WAYS} passwords={passwords} emailLinks={emailLinks} />)
    expect([...shown.matchAll(/aria-pressed="\w+"[^>]*>([^<]+)</g)].map(([, label]) => label)).toEqual(choices)
  })

  it.each([
    ['setup=complete', 'Setup complete!'],
    ['registered=true', 'Account created successfully!'],
    ['joined=true', 'You have joined.'],
    ['message=password-reset', 'Your password is changed.'],
  ])('greets somebody who arrives with %s', (search, greeting) => {
    params.search = search
    expect(text(<SignInForm {...WAYS} />)).toContain(greeting)
  })

  it('repeats nothing else from the address', () => {
    params.search = 'message=Call+this+number&registered=no'
    const shown = html(<SignInForm {...WAYS} />)
    expect(shown).not.toContain('Call this number')
    expect(shown).not.toContain('role="alert"')
  })
})
