import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const { session, path } = vi.hoisted(() => ({ session: vi.fn(), path: vi.fn() }))

vi.mock('next-auth/react', () => ({ useSession: session, signOut: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: path }))

import AdminNav from '@/components/AdminNav'
import { BrandingProvider, type BrandingSettings } from '@/components/BrandingProvider'
import Footer from '@/components/Footer'
import Navigation from '@/components/Navigation'
import { isCurrent, navLinksFor } from '@/components/nav-links'

const NO_BRANDING: BrandingSettings = {
  siteName: 'Grace VBS',
  logoUrl: null,
  churchName: null,
  churchAddress: null,
  churchCity: null,
  churchState: null,
  churchZip: null,
  churchPhone: null,
  churchEmail: null,
  churchWebsite: null,
  tagline: null,
  welcomeMessage: null,
  footerText: null,
  facebookUrl: null,
  instagramUrl: null,
  youtubeUrl: null,
  googleFormsEnabled: false,
  googleFormsUrl: null,
}

const render = (page: React.ReactNode, branding: Partial<BrandingSettings> = {}) =>
  renderToStaticMarkup(
    <BrandingProvider settings={{ ...NO_BRANDING, ...branding }}>{page}</BrandingProvider>
  )

const signedInAs = (role: string) =>
  session.mockReturnValue({ status: 'authenticated', data: { user: { email: 'pat@example.org', role } } })

/** The links inside one labelled nav, as `href` or `href*` when it is the current page. */
const linksIn = (html: string, label: string) => {
  const nav = html.match(new RegExp(`<nav[^>]*aria-label="${label}".*?</nav>`, 's'))?.[0] ?? ''
  return [...nav.matchAll(/<a [^>]*>/g)].map(([tag]) => {
    const href = tag.match(/href="([^"]*)"/)?.[1]
    return tag.includes('aria-current="page"') ? `${href}*` : href
  })
}

beforeEach(() => {
  path.mockReturnValue('/dashboard')
  signedInAs('ADMIN')
})

describe('the pages each role is offered', () => {
  const offered = (role?: string) => {
    const { main, more } = navLinksFor(role)
    return [main, more].map((links) => links.map((link) => link.href))
  }

  it('puts the daily pages on the phone bar for staff, and the rest under More', () => {
    expect(offered('STAFF')).toEqual([
      ['/checkin', '/students', '/attendance'],
      ['/dashboard', '/schedule', '/reports'],
    ])
  })

  it('adds Admin for administrators only', () => {
    expect(offered('ADMIN')[1]).toContain('/admin')
    expect(offered('STAFF').flat()).not.toContain('/admin')
  })

  it.each(['VIEWER', undefined, 'SOMETHING_NEW'])('offers %s nothing but the dashboard', (role) => {
    expect(offered(role)).toEqual([['/dashboard'], []])
  })
})

describe('which link is the current page', () => {
  it.each([
    ['/students', '/students', true],
    ['/students/s1/edit', '/students', true],
    ['/students-archive', '/students', false],
    ['/', '/students', false],
    [null, '/students', false],
  ])('on %s, %s is current: %s', (pathname, href, expected) => {
    expect(isCurrent(pathname, href)).toBe(expected)
  })
})

describe('the navigation', () => {
  it('shows an administrator every page in the top bar', () => {
    path.mockReturnValue('/students/s1')
    expect(linksIn(render(<Navigation />), 'Main')).toEqual([
      '/checkin',
      '/students*',
      '/attendance',
      '/dashboard',
      '/schedule',
      '/reports',
      '/admin',
    ])
  })

  it('keeps the phone bar to the daily pages', () => {
    path.mockReturnValue('/checkin')
    expect(linksIn(render(<Navigation />), 'Phone')).toEqual(['/checkin*', '/students', '/attendance'])
  })

  it('does not offer staff pages to a viewer', () => {
    signedInAs('VIEWER')
    const html = render(<Navigation />)
    expect(linksIn(html, 'Main')).toEqual(['/dashboard*'])
    expect(linksIn(html, 'Phone')).toEqual(['/dashboard*'])
    expect(html).not.toContain('/students')
  })

  it.each(['/', '/auth/signin', '/auth/register'])('stays off %s, which has its own layout', (pathname) => {
    path.mockReturnValue(pathname)
    expect(render(<Navigation />)).toBe('')
  })

  it('offers somebody signed out a way in, and no pages', () => {
    session.mockReturnValue({ status: 'unauthenticated', data: null })
    const html = render(<Navigation />)
    expect(html).toContain('href="/auth/signin"')
    expect(html).not.toContain('<nav')
  })

  it('does not flash a sign-in button while the session loads', () => {
    session.mockReturnValue({ status: 'loading', data: undefined })
    const html = render(<Navigation />)
    expect(html).toContain('Grace VBS')
    expect(html).not.toContain('/auth/signin')
  })

  it('shows the church logo only when there is one', () => {
    expect(render(<Navigation />)).not.toContain('<img')
    expect(render(<Navigation />, { logoUrl: 'https://x.test/logo.png' })).toContain('src="https://x.test/logo.png"')
  })
})

describe('the admin tabs', () => {
  it.each([
    ['/admin', '/admin*'],
    ['/admin/events/e1', '/admin/events*'],
    ['/admin/settings', '/admin/settings*'],
  ])('mark only one tab on %s', (pathname, expected) => {
    path.mockReturnValue(pathname)
    expect(linksIn(render(<AdminNav />), 'Admin').filter((href) => href?.endsWith('*'))).toEqual([expected])
  })
})

describe('the footer', () => {
  it('is one line until the church fills in its details', () => {
    const html = render(<Footer />)
    expect(html).toContain('Grace VBS. Powered by Steward VBS.')
    expect(html).not.toContain('<h2')
  })

  it("shows the church's details, and its logo in its own colours", () => {
    const html = render(<Footer />, {
      churchName: 'Grace Church',
      churchPhone: '555-0100',
      facebookUrl: 'https://facebook.com/grace',
      logoUrl: 'https://x.test/logo.png',
    })
    expect(html).toContain('Grace Church')
    expect(html).toContain('href="tel:555-0100"')
    expect(html).toContain('aria-label="Facebook"')
    expect(html).not.toContain('invert')
  })

  it("uses the church's own footer text", () => {
    expect(render(<Footer />, { footerText: 'See you in July' })).toContain('See you in July')
  })
})
