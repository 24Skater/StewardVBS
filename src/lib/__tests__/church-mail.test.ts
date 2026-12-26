import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findUnique, warn } = vi.hoisted(() => ({ findUnique: vi.fn(), warn: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { org: { findUnique } } }))
vi.mock('@/lib/logger', () => ({ logger: { warn } }))

import { contrast } from '@/lib/brand-colour'
import { churchMail, mailBrand } from '@/lib/church-mail'

const BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
const PNG = `data:image/png;base64,${BYTES.toString('base64')}`
const BRAND = { siteName: 'Grace VBS', primaryColor: '#1D4ED8', logoUrl: null }
const LETTER = {
  to: 'ada@example.org',
  subject: 'Hello',
  opening: 'Pat invited you.',
  action: 'Create your account',
  link: 'https://vbs.church.org/auth/register?token=abc&x=1',
  closing: 'You can ignore this.',
}
/** The button's two colours, as a mail program would draw them. */
const buttonIn = (html = '') => /border-radius:6px;background:(#\w{6});color:(#\w{6})/.exec(html)!.slice(1)

beforeEach(() => {
  vi.resetAllMocks()
})

describe("a church's branding for its emails", () => {
  it('is what the church saved', async () => {
    findUnique.mockResolvedValue({ settings: BRAND })
    expect(await mailBrand('org-1')).toEqual(BRAND)
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'org-1' } }))
  })

  it.each([
    ['has saved nothing', { settings: null }],
    ['does not exist', null],
  ])('is the plain one for a church that %s', async (_name, org) => {
    findUnique.mockResolvedValue(org)
    expect(await mailBrand('org-1')).toMatchObject({ siteName: 'Steward VBS', logoUrl: null })
  })

  it('does not ask the database when there is no church', async () => {
    expect((await mailBrand(undefined)).siteName).toBe('Steward VBS')
    expect(findUnique).not.toHaveBeenCalled()
  })

  it('never stops an email, and says so in the log', async () => {
    findUnique.mockRejectedValue(new Error('database away'))
    expect((await mailBrand('org-1')).siteName).toBe('Steward VBS')
    expect(warn).toHaveBeenCalledOnce()
  })
})

describe('an email', () => {
  it('says the same in plain text as in HTML', () => {
    const { text, html } = churchMail(BRAND, LETTER)
    for (const part of ['Grace VBS', LETTER.opening, LETTER.action, LETTER.closing]) {
      expect(text).toContain(part)
      expect(html).toContain(part)
    }
    expect(text).toContain(LETTER.link)
  })

  it('goes to the person with the subject, and says nothing about the sender', () => {
    const mail = churchMail(BRAND, LETTER)
    expect(mail).toMatchObject({ to: LETTER.to, subject: LETTER.subject })
    expect(mail).not.toHaveProperty('from')
  })

  it('links the button and spells the address out', () => {
    const { html = '' } = churchMail(BRAND, LETTER)
    const plain = html.replaceAll('&#x2F;', '/').replaceAll('&amp;', '&')
    expect(plain).toContain(`<a href="${LETTER.link}"`)
    expect(plain).toContain(`browser:<br>${LETTER.link}<`)
  })

  it('cannot be given markup through a name', () => {
    const nasty = '<img src=x onerror=alert(1)>"\''
    const { html = '' } = churchMail({ ...BRAND, siteName: nasty }, { ...LETTER, opening: nasty, closing: nasty })
    expect(html).not.toContain('<img')
    expect(html.match(/&lt;img src=x/g)).toHaveLength(3)
  })
})

describe('the button colour', () => {
  it.each([
    ['dark', '#0B1F3A'],
    ['bright', '#FFEE00'],
    ['middling', '#808080'],
    ['the default gold', '#E8B847'],
  ])('can be read on a %s one', (_name, primaryColor) => {
    const [background, words] = buttonIn(churchMail({ ...BRAND, primaryColor }, LETTER).html)
    expect(background).toBe(primaryColor)
    expect(contrast(background, words)).toBeGreaterThanOrEqual(4.5)
  })

  it('falls back to gold for anything that is not a colour', () => {
    const { html = '' } = churchMail({ ...BRAND, primaryColor: 'red;}</style>' }, LETTER)
    expect(buttonIn(html)[0]).toBe('#E8B847')
    expect(html).not.toContain('</style>')
  })
})

describe('the logo', () => {
  it('travels inside the message, so no address has to be reachable', () => {
    const { html, attachments } = churchMail({ ...BRAND, logoUrl: PNG }, LETTER)
    expect(attachments).toEqual([
      expect.objectContaining({ filename: 'logo.png', contentType: 'image/png', contentDisposition: 'inline', content: BYTES }),
    ])
    expect(html).toContain(`src="cid:${attachments![0].cid}"`)
    expect(html).toContain('Grace VBS')
  })

  it('is kept to the width of a phone', () => {
    const { html } = churchMail({ ...BRAND, logoUrl: PNG }, LETTER)
    expect(html).toMatch(/<img[^>]*max-width:100%;max-height:56px/)
  })

  it.each([
    ['none', null],
    ['one with a script in it', 'data:image/svg+xml;base64,PHN2Zz4='],
    ['a web address', 'https://tracker.example/logo.png'],
  ])('is left out for %s', (_name, logoUrl) => {
    const mail = churchMail({ ...BRAND, logoUrl }, LETTER)
    expect(mail).not.toHaveProperty('attachments')
    expect(mail.html).not.toContain('<img')
  })
})
