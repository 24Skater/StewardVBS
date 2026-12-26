import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  auditLog: vi.fn(),
  revalidatePath: vi.fn(),
  findUnique: vi.fn(),
}))

vi.mock('@/app/globals.css', () => ({}))
vi.mock('@/lib/auth', () => ({ requireRole: mocks.requireRole }))
vi.mock('@/lib/settings', () => ({ getSettings: mocks.getSettings, updateSettings: mocks.updateSettings }))
vi.mock('@/lib/audit-log', () => ({ auditLog: mocks.auditLog }))
vi.mock('@/lib/prisma', () => ({ prisma: { student: { findUnique: mocks.findUnique } } }))
vi.mock('@/components/Navigation', () => ({ default: () => null }))
vi.mock('@/components/SessionProvider', () => ({ SessionProvider: ({ children }: { children: unknown }) => children }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))

import RootLayout, { dynamic, generateMetadata } from '@/app/layout'
import { GET as getIcon } from '@/app/api/branding/icon/route'
import SettingsPage from '@/app/admin/settings/page'
import { saveBranding } from '@/app/admin/settings/actions'
import BadgePage from '@/app/students/[id]/badge/page'
import { MAX_LOGO_LENGTH } from '@/lib/logo'
import { aStudent, fieldNames, formOf, html, text } from '@/test/pages'

const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64')}`

const SETTINGS = {
  siteName: 'Grace VBS',
  primaryColor: '#E8B847',
  logoUrl: null,
  churchName: 'Grace Church',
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
  updatedAt: new Date(1000),
}

const FIELDS = {
  siteName: 'Grace VBS',
  primaryColor: '#1d4ed8',
  churchName: 'Grace Church',
  churchAddress: '',
  churchCity: '',
  churchState: '',
  churchZip: '',
  churchPhone: '',
  churchEmail: '',
  churchWebsite: '',
  tagline: '',
  welcomeMessage: '',
  footerText: '',
  facebookUrl: '',
  instagramUrl: '',
  youtubeUrl: '',
}
const submit = (over: Record<string, string> = {}) => saveBranding(formOf({ ...FIELDS, ...over }))
const has = (over: Partial<Record<keyof typeof SETTINGS, unknown>>) =>
  mocks.getSettings.mockResolvedValue({ ...SETTINGS, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireRole.mockReset().mockResolvedValue({ user: { id: 'admin-1', role: 'ADMIN' } })
  has({})
})

describe('saving the branding', () => {
  it('stores a tidy colour, and empty boxes as nothing', async () => {
    expect(await submit({ tagline: '  Growing together ' })).toEqual({ saved: true })
    expect(mocks.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ primaryColor: '#1D4ED8', tagline: 'Growing together', churchPhone: null })
    )
  })

  it('goes back to the VBS colour when the box is empty', async () => {
    await submit({ primaryColor: ' ' })
    expect(mocks.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ primaryColor: '#E8B847' }))
  })

  it('refreshes every page, and records who changed what', async () => {
    await submit()
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/', 'layout')
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'admin-1',
        action: 'SETTINGS_UPDATED',
        details: expect.objectContaining({ primaryColor: '#1D4ED8', logoChanged: false }),
      })
    )
  })

  it('is for administrators, and stops before saving for anybody else', async () => {
    mocks.requireRole.mockRejectedValue(new Error('Forbidden'))
    await expect(submit()).rejects.toThrow('Forbidden')
    expect(mocks.requireRole).toHaveBeenCalledWith('ADMIN')
    expect(mocks.updateSettings).not.toHaveBeenCalled()
  })

  it.each([
    [{ siteName: '  ' }, 'Site name is required'],
    [{ siteName: 'x'.repeat(101) }, 'Site name must be 100 characters or less'],
    [{ primaryColor: 'red' }, 'Church colour must look like #1D4ED8'],
    [{ primaryColor: '#1D4ED8;color:red' }, 'Church colour must look like #1D4ED8'],
    [{ churchWebsite: 'javascript:alert(1)' }, 'Website must be a web address that starts with https://'],
    [{ facebookUrl: 'facebook.com/grace' }, 'Facebook must be a web address that starts with https://'],
    [{ youtubeUrl: 'data:text/html,hi' }, 'YouTube must be a web address that starts with https://'],
    [{ churchEmail: 'office' }, 'Email address does not look right'],
    [{ welcomeMessage: 'x'.repeat(5001) }, 'Welcome message must be 5000 characters or less'],
  ])('refuses %j and says why', async (over, reason) => {
    expect(await submit(over)).toEqual({ errors: [reason] })
    expect(mocks.updateSettings).not.toHaveBeenCalled()
    expect(mocks.auditLog).not.toHaveBeenCalled()
  })

  it('names every problem at once', async () => {
    expect(await submit({ siteName: '', primaryColor: 'red' })).toEqual({
      errors: ['Site name is required', 'Church colour must look like #1D4ED8'],
    })
  })

  it('leaves the logo alone when it was not sent', async () => {
    await submit()
    expect(mocks.updateSettings.mock.calls[0][0].logoUrl).toBeUndefined()
  })

  it('takes a new logo, and takes one away', async () => {
    await submit({ logoUrl: PNG })
    await submit({ logoUrl: '' })
    expect(mocks.updateSettings.mock.calls.map(([data]) => data.logoUrl)).toEqual([PNG, null])
  })

  it.each([
    ['an address on another site', 'https://evil.example/logo.png'],
    ['an SVG, which can carry a script', 'data:image/svg+xml;base64,PHN2Zy8+'],
    ['a page', 'data:text/html;base64,PHN2Zy8+'],
    ['text that says it is a PNG', 'data:image/png;base64,aGVsbG8gd29ybGQ='],
    ['one that would slow every page', `${PNG.slice(0, -4)}${'A'.repeat(MAX_LOGO_LENGTH)}`],
  ])('refuses %s as a logo', async (_name, logoUrl) => {
    expect(await submit({ logoUrl })).toEqual({ errors: ['That logo could not be used. Try a PNG or JPG'] })
    expect(mocks.updateSettings).not.toHaveBeenCalled()
  })
})

describe('the settings screen', () => {
  it('is for administrators', async () => {
    mocks.requireRole.mockRejectedValue(new Error('Forbidden'))
    await expect(SettingsPage()).rejects.toThrow('Forbidden')
    expect(mocks.getSettings).not.toHaveBeenCalled()
  })

  it('has a box for everything the save reads, and nothing else', async () => {
    expect(fieldNames(html(await SettingsPage())).sort()).toEqual(Object.keys(FIELDS).sort())
  })

  it('leaves the colour empty until the church picks one', async () => {
    const page = html(await SettingsPage())
    expect(page).toMatch(/<input[^>]*name="primaryColor"[^>]*value=""/)
    expect(page).not.toContain('Use VBS gold')
  })

  it('shows the saved colour, a way back, and a preview in it', async () => {
    has({ primaryColor: '#1D4ED8' })
    const page = html(await SettingsPage())
    expect(page).toContain('Use VBS gold')
    expect(page).toMatch(/data-testid="branding-preview"[^>]* style="--st-primary:#1D4ED8;/)
  })

  it('warns about a colour too pale to see', async () => {
    const warning = 'This colour is very pale'
    has({ primaryColor: '#FFFDE7' })
    expect(text(await SettingsPage())).toContain(warning)
    has({ primaryColor: '#1D4ED8' })
    expect(text(await SettingsPage())).not.toContain(warning)
  })
})

describe('every page', () => {
  const root = async () => html(await RootLayout({ children: 'page' }))

  it("wears the church's colour", async () => {
    has({ primaryColor: '#1D4ED8' })
    expect(await root()).toMatch(/<html[^>]*style="--st-primary:#1D4ED8;[^"]*--st-primaryFg:#FFFFFF/)
  })

  it.each([
    ['has not picked one', () => has({})],
    ['has something else stored', () => has({ primaryColor: '"><script>' })],
    ['cannot be looked up', () => mocks.getSettings.mockRejectedValue(new Error('down'))],
  ])('wears VBS gold when the church %s', async (_name, arrange) => {
    arrange()
    const page = await root()
    expect(page).toContain('data-product="vbs"')
    expect(page).not.toContain('--st-primary')
    expect(page).not.toContain('<script>')
  })

  it('uses the logo as the browser icon', async () => {
    has({ logoUrl: PNG })
    expect((await generateMetadata()).icons).toEqual({ icon: '/api/branding/icon?v=1000' })
    const icon = await getIcon()
    expect(icon.headers.get('Content-Type')).toBe('image/png')
    expect(Buffer.from(await icon.arrayBuffer()).toString('base64')).toBe(PNG.split(',')[1])
  })

  it('gives a new logo a new address, because browsers keep the old one', async () => {
    has({ logoUrl: PNG, updatedAt: new Date(2000) })
    expect((await generateMetadata()).icons).toEqual({ icon: '/api/branding/icon?v=2000' })
  })

  it('is made when it is asked for, never at build time for every church', () => {
    expect(dynamic).toBe('force-dynamic')
  })

  it.each([
    ['no logo', null],
    ['an SVG saved before they were refused, which could carry a script', 'data:image/svg+xml;base64,PHN2Zy8+'],
  ])('keeps the VBS icon with %s', async (_name, logoUrl) => {
    has({ logoUrl })
    expect((await generateMetadata()).icons).toEqual({ icon: '/favicon.svg' })
    expect((await getIcon()).status).toBe(404)
  })
})

describe('the printed badge', () => {
  const LISTED = { id: 1, name: 'Grandma Jo', relationship: 'Grandmother', phone: '555-0110', altPhone: null }
  const MUM = { id: 9, name: 'Orla', relationship: 'Mother', phone: '555-0199', isPrimary: true }
  const badge = () => BadgePage({ params: Promise.resolve({ id: '7' }) })
  const student = (over: object = {}) =>
    mocks.findUnique.mockResolvedValue({ ...aStudent(), events: [], emergencyContacts: [], parents: [], ...over })

  it('is for staff', async () => {
    mocks.requireRole.mockRejectedValue(new Error('Forbidden'))
    await expect(badge()).rejects.toThrow('Forbidden')
    expect(mocks.requireRole).toHaveBeenCalledWith('STAFF')
    expect(mocks.findUnique).not.toHaveBeenCalled()
  })

  it.each(['abc', '404'])('is not found for %s', async (id) => {
    mocks.findUnique.mockResolvedValue(null)
    await expect(BadgePage({ params: Promise.resolve({ id }) })).rejects.toThrow('NOT_FOUND')
  })

  it('has the contact typed on the student form', async () => {
    student({ emergencyContact: 'Uncle Fin', emergencyPhone: '555-0123', emergencyRelationship: 'Uncle' })
    expect(text(await badge())).toMatch(/Uncle Fin \(Uncle\) 555-0123/)
  })

  it('has the listed contact instead of the form when there is one', async () => {
    student({ emergencyContacts: [LISTED], emergencyContact: 'Uncle Fin', emergencyPhone: '555-0123' })
    const page = text(await badge())
    expect(page).toContain('Grandma Jo (Grandmother) 555-0110')
    expect(page).not.toContain('Uncle Fin')
  })

  it('puts somebody with a number before somebody without', async () => {
    student({ emergencyContacts: [{ ...LISTED, phone: null }], parents: [MUM] })
    const page = text(await badge())
    expect(page).toContain('Orla (Mother) 555-0199')
    expect(page).not.toContain('Grandma Jo')
  })

  it('asks only for the primary parent, because another may not be allowed to be called', async () => {
    student()
    await badge()
    expect(mocks.findUnique.mock.calls[0][0].include.parents).toEqual({ where: { isPrimary: true }, take: 1 })
  })

  it('has somebody once who is both a contact and the primary parent', async () => {
    student({ emergencyContacts: [{ ...LISTED, name: 'Orla B', phone: '(555) 0199' }], parents: [MUM] })
    expect(text(await badge()).match(/0199/g)).toHaveLength(1)
  })

  it('has room for two', async () => {
    student({ emergencyContacts: [1, 2, 3].map((id) => ({ ...LISTED, id, name: `Contact ${id}`, phone: `555-010${id}` })) })
    const page = text(await badge())
    expect(page).toContain('Contact 2')
    expect(page).not.toContain('Contact 3')
  })

  it.each([
    [{}, 'No emergency contact listed. Ask the church office.'],
    // Somebody taken off the parents list can still be on the form, so the form's parent is never printed.
    [{ parentName: 'Dermot', parentPhone: '555-0177' }, 'No emergency contact listed. Ask the church office.'],
    [{ emergencyContacts: [{ ...LISTED, phone: null }] }, 'Grandma Jo (Grandmother) No phone number'],
  ])('says so when nobody can be called', async (over, words) => {
    student(over)
    const page = text(await badge())
    expect(page).toContain(words)
    expect(page).not.toContain('Dermot')
  })

  it('has the whole allergy and medical note', async () => {
    const allergies = 'Tree nuts, peanuts and sesame. '.repeat(8).trim()
    student({ allergies, medicalNotes: 'Asthma. Inhaler in blue bag.' })
    const page = await badge()
    expect(text(page)).toContain(`Allergies: ${allergies}`)
    expect(text(page)).toContain('Notes: Asthma. Inhaler in blue bag.')
    expect(html(page)).not.toMatch(/truncate|line-clamp/)
  })

  it('has no medical block without anything in it', async () => {
    student()
    expect(text(await badge())).not.toContain('Medical alert')
  })

  it("has the church's names and logo, and the event", async () => {
    has({ logoUrl: PNG })
    student({ events: [{ event: { year: 2026, theme: 'Deep Sea' } }] })
    const page = await badge()
    expect(text(page)).toMatch(/Grace Church Grace VBS 2026 • Deep Sea/)
    expect(html(page)).toContain(`src="${PNG}"`)
  })

  it('has the age only when the birthday is known, even for a baby', async () => {
    student()
    expect(text(await badge())).not.toContain('Age')
    student({ dateOfBirth: new Date() })
    expect(text(await badge())).toContain('Age 0')
  })
})
