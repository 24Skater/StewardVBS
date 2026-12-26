import { describe, expect, it, vi } from 'vitest'

const { params } = vi.hoisted(() => ({ params: { current: '' } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(params.current),
}))

import ActionForm from '@/components/ActionForm'
import Bars from '@/components/Bars'
import ColorPicker from '@/components/ColorPicker'
import ConfirmButton from '@/components/ConfirmButton'
import DeleteButton from '@/components/DeleteButton'
import ImageUpload from '@/components/ImageUpload'
import NameLink from '@/components/NameLink'
import NoActiveEvent from '@/components/NoActiveEvent'
import PageHeader from '@/components/PageHeader'
import RosterFilters from '@/components/RosterFilters'
import Section from '@/components/Section'
import Stat from '@/components/Stat'
import { EmailLink, PersonAvatar, PhoneLink } from '@/components/person'
import { fieldNames, html, text } from '@/test/pages'

const noAction = async () => {}

describe('PageHeader', () => {
  it('gives the page its one main heading', () => {
    const page = html(<PageHeader title="Students" description="Everyone on the roster" />)

    expect(page.match(/<h1/g)).toHaveLength(1)
    expect(page).toContain('Everyone on the roster')
  })

  it('makes the way back a real link, not a button inside a link', () => {
    const page = html(<PageHeader title="Edit" back={{ href: '/students/7', label: 'Back to profile' }} />)

    expect(page).toMatch(/<a[^>]*href="\/students\/7"[^>]*>.*Back to profile/)
    expect(page).not.toContain('<button')
  })

  it('leaves the way back out when there is none', () => {
    expect(html(<PageHeader title="Students" />)).not.toContain('<a')
  })
})

describe('Section', () => {
  it('says what its Manage link manages, for people who hear links out of context', () => {
    const page = html(
      <Section title="Emergency Contacts" manageHref="/students/7/emergency">
        x
      </Section>
    )

    expect(page).toMatch(/href="\/students\/7\/emergency"[^>]*>Manage<span class="sr-only"> Emergency Contacts</)
  })

  it.each([
    ['warning', 'bg-warning/10'],
    ['danger', 'bg-danger/10'],
  ] as const)('shows the %s tone', (tone, colour) => {
    expect(html(<Section title="Medical" tone={tone}>x</Section>)).toContain(colour)
  })

  it('is plain and unlinked by default', () => {
    const page = html(<Section title="Notes">x</Section>)

    expect(page).not.toMatch(/warning|danger|<a/)
  })
})

describe('contact links', () => {
  it('dials a phone number', () => {
    const page = html(<PhoneLink number="555-0100" note="alternate" />)

    expect(page).toContain('href="tel:555-0100"')
    expect(page).toContain('(alternate)')
  })

  it('writes to an email address', () => {
    expect(html(<EmailLink address="dana@example.com" />)).toContain('href="mailto:dana@example.com"')
  })

  it('shows an initial until a picture has loaded', () => {
    expect(text(<PersonAvatar person={{ name: 'maeve' }} />).trim()).toBe('M')
  })
})

describe('NameLink', () => {
  const student = { id: 7, name: "Maeve O'Brien", category: 'Youth', size: 'YM' }

  it('opens the profile', () => {
    expect(html(<NameLink student={student} />)).toContain('href="/students/7"')
  })

  it('carries the category and size only where those columns are hidden', () => {
    expect(html(<NameLink student={student} />)).toMatch(/<span class="[^"]*sm:hidden[^"]*">Youth • YM</)
  })

  it('shows an apostrophe as an apostrophe', () => {
    expect(text(<NameLink student={student} />)).toContain("Maeve O'Brien")
  })
})

describe('NoActiveEvent', () => {
  it('passes on what went wrong', () => {
    const words = text(<NoActiveEvent title="Check-In" error={new Error('No active event for 2026')} />)

    expect(words).toContain('Check-In')
    expect(words).toContain('No active event for 2026')
  })

  it('says what to do when the reason is unknown', () => {
    expect(text(<NoActiveEvent title="Check-In" error="boom" />)).toContain('activate an event in the admin panel')
  })
})

describe('buttons that ask first', () => {
  it('DeleteButton submits its form and looks destructive', () => {
    const page = html(
      <DeleteButton action={noAction} confirmMessage="Sure?">
        Delete Student
      </DeleteButton>
    )

    expect(page).toMatch(/<button[^>]*type="submit"/)
    expect(page).toContain('bg-danger')
  })

  it('ConfirmButton is big enough to tap, and a caller can restyle it', () => {
    const button = (className?: string) =>
      html(
        <ConfirmButton action={noAction} confirmMessage="Sure?" className={className}>
          Remove
        </ConfirmButton>
      )

    expect(button()).toContain('min-h-11')
    expect(button('text-sm')).toContain('class="text-sm"')
  })

  it('ConfirmButton shows no refusal before anything was refused', () => {
    const page = html(
      <ConfirmButton action={noAction} confirmMessage="Sure?">
        Remove
      </ConfirmButton>
    )

    expect(page).not.toContain('role="alert"')
  })
})

describe('ImageUpload', () => {
  it('offers an upload when there is no photo, and nothing to remove', () => {
    const words = text(<ImageUpload name="profileImageUrl" />)

    expect(words).toContain('Upload a photo')
    expect(words).not.toContain('Remove')
  })

  it('submits the current photo unchanged when nobody touches it', () => {
    const page = html(<ImageUpload name="profileImageUrl" currentImage="/api/files/photo/a.png" />)

    expect(page).toMatch(/<input type="hidden" name="profileImageUrl" value="\/api\/files\/photo\/a.png"/)
    expect(text(<ImageUpload name="p" currentImage="/a.png" />)).toMatch(/Change.*Remove/)
  })

  it('never submits the surrounding form from its own buttons', () => {
    const page = html(<ImageUpload name="profileImageUrl" currentImage="/a.png" />)

    expect(page).not.toContain('type="submit"')
    expect(page.match(/<button[^>]*type="button"/g)).toHaveLength(2)
  })
})

describe('RosterFilters', () => {
  const categories = [{ name: 'Youth' }, { name: 'Jovenes' }]
  const at = (query: string, page: React.ReactNode) => {
    params.current = query
    return html(page)
  }

  it('offers only the filters its page supports', () => {
    expect(fieldNames(at('', <RosterFilters path="/checkin" categories={categories} />))).toEqual(['q', 'category'])
    expect(fieldNames(at('', <RosterFilters path="/attendance" categories={categories} withDate />))).toEqual([
      'date',
      'q',
      'category',
    ])
    expect(fieldNames(at('', <RosterFilters path="/students" categories={categories} sizes={['YM']} />))).toEqual([
      'q',
      'category',
      'size',
    ])
  })

  it('shows the filters that are in the address', () => {
    const page = at(
      'q=mae&category=Jovenes&date=2026-06-02',
      <RosterFilters path="/attendance" categories={categories} withDate />
    )

    expect(page).toContain('value="mae"')
    expect(page).toContain('<option value="Jovenes" selected="">Jovenes</option>')
    expect(page).toContain('value="2026-06-02"')
  })

  it("shows today when no date was chosen", () => {
    const page = at('', <RosterFilters path="/attendance" categories={categories} withDate />)
    const now = new Date()
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-')

    expect(page).toContain(`value="${today}"`)
  })

  it('has Reset as a plain button', () => {
    expect(at('', <RosterFilters path="/checkin" categories={categories} />)).toMatch(/<button[^>]*>Reset</)
  })
})

describe('PageHeader inside the admin panel', () => {
  it('is a second-level heading, because the panel has the first', () => {
    const page = html(<PageHeader level="h2" title="Events" />)
    expect(page).toContain('<h2')
    expect(page).not.toContain('<h1')
  })
})

describe('Stat', () => {
  it('names the number, and links only when there is somewhere to go', () => {
    expect(text(<Stat label="Paid" value={0} hint="0% of students" />)).toBe(' Paid 0 0% of students ')
    expect(html(<Stat label="Paid" value={0} />)).not.toContain('<a')
    expect(html(<Stat label="Users" value={3} href="/admin/users" />)).toMatch(/<dt[^>]*><a[^>]*href="\/admin\/users"[^>]*>Users</)
  })
})

describe('Bars', () => {
  it('writes every number, and hides the drawing from a screen reader', () => {
    const page = html(<Bars bars={[{ name: 'Youth', count: 4 }, { name: 'Kids', count: 2 }]} empty="None" />)
    expect(page).toMatch(/Youth<\/dt><dd[^>]*>4<\/dd><dd aria-hidden="true"/)
    expect(page).toContain('width:100%')
    expect(page).toContain('width:50%')
  })

  it('draws nothing for zero, even when everything is zero', () => {
    const page = html(<Bars bars={[{ name: 'Youth', count: 0 }]} empty="None" />)
    expect(page).toContain('width:0%')
    expect(page).not.toContain('NaN')
  })

  it('says so when there is nothing to count', () => {
    expect(text(<Bars bars={[]} empty="No categories yet" />)).toContain('No categories yet')
  })
})

describe('ActionForm', () => {
  const save = async () => undefined

  it('offers a way out when it has somewhere to go back to', () => {
    const page = html(<ActionForm action={save} submitLabel="Save" doneHref="/admin/events">x</ActionForm>)
    expect(page).toMatch(/<a[^>]*href="\/admin\/events"[^>]*>Cancel/)
    expect(page).not.toContain('role="status"')
  })

  it('has a place to say it saved when it stays', () => {
    const page = html(<ActionForm action={save} submitLabel="Add">x</ActionForm>)
    expect(page).toContain('role="status"')
    expect(page).not.toContain('Cancel')
  })
})

describe('ColorPicker', () => {
  it('may be left empty, and submits one value', () => {
    const page = html(<ColorPicker name="color" label="Color" />)
    expect(fieldNames(page)).toEqual(['color'])
    expect(page).toMatch(/name="color"[^>]*value=""/)
    expect(page).toContain('aria-label="Pick the color"')
  })

  it('gives the browser a colour it can show, whatever is stored', () => {
    expect(html(<ColorPicker name="color" label="Color" defaultValue="nonsense" />)).toMatch(/type="color"[^>]*value="#[0-9a-f]{6}"/)
  })
})
