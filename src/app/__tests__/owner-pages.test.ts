import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const { invitations } = vi.hoisted(() => ({ invitations: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn(), useRouter: () => ({}) }))
vi.mock('@/lib/setup', () => ({ needsSetup: async () => false }))
vi.mock('@/lib/settings', () => ({ getSettings: async () => ({ siteName: 'VBS' }) }))
vi.mock('@/lib/auth', () => ({ requireRole: async () => ({}) }))
vi.mock('@/lib/invitations', () => ({ getPendingInvitations: invitations }))

import InvitationNeededPage from '@/app/auth/invitation-needed/page'
import InviteUserPage from '@/app/admin/users/invite/page'

afterEach(() => vi.unstubAllEnvs())

describe('the page that says an invitation is needed', () => {
  const page = async (root: string) => {
    vi.stubEnv('PLATFORM_ROOT_DOMAIN', root)
    vi.stubEnv('PLATFORM_SERVICE_TOKEN', '')
    return renderToStaticMarkup(await InvitationNeededPage())
  }

  it('sends somebody who just signed up to their mail, when hosted', async () => {
    expect(await page('example.test')).toContain('open the invitation we emailed you')
  })

  it('says nothing about signing up on a self-hosted install', async () => {
    expect(await page('')).not.toContain('signed up')
  })
})

describe('the invitations page', () => {
  const invitation = (expiresAt: Date) => ({
    id: 'i1',
    email: 'ada@example.org',
    role: 'ADMIN',
    expiresAt,
    createdAt: new Date(),
    inviter: { name: 'Steward', email: 'x@example.org' },
  })
  const page = async (expiresAt: Date) => {
    invitations.mockResolvedValue([invitation(expiresAt)])
    return renderToStaticMarkup(createElement('div', null, await InviteUserPage()))
  }

  it('does not promise that every invitation expires', async () => {
    const shown = await page(new Date('9999-12-31T00:00:00Z'))
    expect(shown).toContain('Does not expire')
    expect(shown).not.toContain('Invitations expire after 7 days.')
    expect(shown).not.toContain('days left')
  })

  it('is as before for one that does', async () => {
    const shown = await page(new Date(Date.now() + 3 * 86_400_000 + 60_000))
    expect(shown).toContain('Invitations expire after 7 days.')
    expect(shown).toContain('3 days left')
  })
})
