import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prisma: {
    event: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
    studentCategory: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn() },
    teacher: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn() },
    membership: { findMany: vi.fn(), count: vi.fn() },
    scheduleSession: { findMany: vi.fn() },
  },
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  getActiveEvent: vi.fn(),
  linkBase: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }))
vi.mock('@/lib/auth', () => ({ requireRole: async () => ({ user: { id: 'me', role: 'ADMIN' } }) }))
vi.mock('@/lib/audit-log', () => ({ auditLog: vi.fn() }))
vi.mock('@/lib/event', () => ({ getActiveEvent: mocks.getActiveEvent }))
vi.mock('@/lib/org-resolve', () => ({ currentOrg: async () => ({ slug: 'grace' }), requireOrgId: async () => 'org-1' }))
vi.mock('@/lib/platform-domain', () => ({ linkBase: mocks.linkBase }))
vi.mock('@/lib/settings', () => ({
  getSettings: mocks.getSettings,
  updateSettings: mocks.updateSettings,
  generateWebhookSecret: () => 'made-just-now',
}))
// It is async, which this renderer cannot wait for. The browser test covers it.
vi.mock('@/components/CategorySelect', () => ({ default: () => null }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: vi.fn(),
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))

import AdminDashboard from '@/app/admin/page'
import CategoriesPage from '@/app/admin/categories/page'
import EditCategoryPage from '@/app/admin/categories/[id]/page'
import NewCategoryPage from '@/app/admin/categories/new/page'
import EventsPage from '@/app/admin/events/page'
import EditEventPage from '@/app/admin/events/[id]/page'
import NewEventPage from '@/app/admin/events/new/page'
import GoogleFormsPage from '@/app/admin/integrations/google-forms/page'
import EditTeacherPage from '@/app/admin/teachers/[id]/page'
import NewTeacherPage from '@/app/admin/teachers/new/page'
import TeachersPage from '@/app/admin/teachers/page'
import UsersPage from '@/app/admin/users/page'
import SchedulePage from '@/app/schedule/page'
import { actionsIn, fieldNames, formOf, html, inZone, text } from '@/test/pages'

const { prisma } = mocks
const at = (id: string) => ({ params: Promise.resolve({ id }) })

const EVENT = {
  id: 3,
  year: 2026,
  theme: 'True North',
  isActive: true,
  startDate: new Date('2026-06-15'),
  endDate: null,
  _count: { studentEvents: 40, attendances: 120, payments: 31, sessions: 8 },
}
const CATEGORY = {
  id: 5,
  name: 'Juniors',
  description: 'Grades 1 to 3',
  color: '#1D4ED8',
  order: 2,
  eventId: null as number | null,
  event: null as { year: number; theme: string | null } | null,
}
const TEACHER = {
  id: 4,
  name: 'Pat Doe',
  email: 'pat@example.org',
  phone: '555-0110',
  bio: null,
  isActive: true,
  profileImage: null,
  profileImageUrl: null,
  _count: { students: 0 },
}
const SETTINGS = {
  googleFormsEnabled: true,
  googleFormsUrl: 'https://docs.google.com/forms/d/e/abc',
  googleFormsAutoApprove: true,
  googleFormsWebhookSecret: 'saved-secret',
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.values(prisma).forEach((table) =>
    Object.entries(table).forEach(([name, call]) => call.mockResolvedValue(name === 'findMany' ? [] : name === 'count' ? 0 : null))
  )
  mocks.getSettings.mockResolvedValue(SETTINGS)
  mocks.getActiveEvent.mockResolvedValue(EVENT)
  mocks.linkBase.mockReturnValue('https://grace.example.org')
})

describe('every admin page', () => {
  it.each([
    ['home', () => AdminDashboard()],
    ['events', () => EventsPage()],
    ['new event', () => NewEventPage()],
    ['categories', () => CategoriesPage()],
    ['new category', () => NewCategoryPage()],
    ['teachers', () => TeachersPage()],
    ['new teacher', () => NewTeacherPage()],
    ['users', () => UsersPage()],
    ['Google Forms', () => GoogleFormsPage()],
  ])('%s has one second-level title, because "Admin Panel" is the first', async (_, open) => {
    const page = html(await open())
    expect(page).not.toContain('<h1')
    expect(page).toMatch(/^<div[^>]*><div[^>]*><div[^>]*><h2/)
  })

  it.each([
    ['event', EditEventPage],
    ['category', EditCategoryPage],
    ['teacher', EditTeacherPage],
  ])('%s says not found for one that is gone, or an address that is not a number', async (_, Page) => {
    await expect(Page(at('3'))).rejects.toThrow('NOT_FOUND')
    await expect(Page(at('abc'))).rejects.toThrow('NOT_FOUND')
  })
})

describe('the admin home', () => {
  it("counts this church's members, not every login on the platform", async () => {
    prisma.membership.count.mockResolvedValue(6)
    expect(html(await AdminDashboard())).toMatch(/href="\/admin\/users"[^>]*>Users<\/a><\/dt><dd[^>]*>6</)
  })

  it('names the active event and links to it', async () => {
    prisma.event.findFirst.mockResolvedValue(EVENT)
    const page = await AdminDashboard()
    expect(text(page)).toContain('Active event: 2026 True North')
    expect(html(page)).toContain('href="/admin/events/3"')
  })

  it('says what is missing when there is none', async () => {
    const page = text(await AdminDashboard())
    expect(page).toContain('No active event')
    expect(page).toContain('Choose an Event')
  })
})

describe('the event list', () => {
  it('offers Set Active only for events that are not', async () => {
    prisma.event.findMany.mockResolvedValue([EVENT, { ...EVENT, id: 2, year: 2025, isActive: false }])
    const page = await EventsPage()
    expect(html(page).match(/Set Active/g)).toHaveLength(1)
    expect(text(page)).toContain('Set Active 2025')
    expect(text(page)).toContain('Edit 2026')
  })

  it('says how to begin when there are none', async () => {
    expect(text(await EventsPage())).toContain('No events yet')
  })
})

describe('the event forms', () => {
  it('ask for the same things', async () => {
    prisma.event.findUnique.mockResolvedValue(EVENT)
    const fields = ['year', 'theme', 'startDate', 'endDate', 'setActive']
    expect(fieldNames(html(await NewEventPage()))).toEqual(fields)
    expect(fieldNames(html(await EditEventPage(at('3'))))).toEqual(fields)
  })

  it('show the saved day, wherever the server is', async () => {
    prisma.event.findUnique.mockResolvedValue(EVENT)
    const page = await inZone('America/Los_Angeles', async () => html(await EditEventPage(at('3'))))
    expect(page).toMatch(/id="startDate"[^>]*value="2026-06-15"/)
    expect(page).toMatch(/id="endDate"[^>]*value=""/)
  })

  it('say truthfully what deleting takes with it', async () => {
    prisma.event.findUnique.mockResolvedValue(EVENT)
    const page = text(await EditEventPage(at('3')))
    expect(page).toContain("the event's enrollments, attendance, payments, schedule and its own categories")
    expect(page).toContain('The students themselves are kept')
  })
})

describe('the category list', () => {
  it('shows the ones for every event first, then those of the newest event', async () => {
    const forEvent = (id: number, year: number) => ({ ...CATEGORY, id, name: `Only ${year}`, event: { year, theme: null } })
    prisma.studentCategory.findMany.mockResolvedValue([forEvent(1, 2025), forEvent(2, 2026), CATEGORY])
    const page = text(await CategoriesPage())
    const order = ['Juniors', 'Only 2026', 'Only 2025'].map((name) => page.indexOf(name))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(page).toContain('All events')
  })

  it('names the category on each button', async () => {
    prisma.studentCategory.findMany.mockResolvedValue([CATEGORY])
    const page = text(await CategoriesPage())
    expect(page).toContain('Edit Juniors')
    expect(page).toContain('Delete Juniors')
  })

  it('draws no swatch for a category without a colour', async () => {
    prisma.studentCategory.findMany.mockResolvedValue([{ ...CATEGORY, color: null }])
    expect(html(await CategoriesPage())).not.toContain('background-color')
  })
})

describe('the category forms', () => {
  beforeEach(() => {
    prisma.event.findMany.mockResolvedValue([{ id: 3, year: 2026, theme: 'True North' }])
  })

  it('ask for the same things', async () => {
    prisma.studentCategory.findUnique.mockResolvedValue(CATEGORY)
    const fields = ['name', 'description', 'color', 'order', 'eventId']
    expect(fieldNames(html(await NewCategoryPage()))).toEqual(fields)
    expect(fieldNames(html(await EditCategoryPage(at('5'))))).toEqual(fields)
  })

  it('show what is saved, including the event it belongs to', async () => {
    prisma.studentCategory.findUnique.mockResolvedValue({ ...CATEGORY, eventId: 3 })
    const page = html(await EditCategoryPage(at('5')))
    expect(page).toMatch(/id="name"[^>]*value="Juniors"/)
    expect(page).toMatch(/id="color"[^>]*value="#1D4ED8"/)
    expect(page).toMatch(/<option value="3" selected="">2026 • True North</)
  })
})

describe('the teacher list', () => {
  it('says what the button will do, not what the teacher is', async () => {
    prisma.teacher.findMany.mockResolvedValue([TEACHER, { ...TEACHER, id: 5, name: 'Lee Fox', isActive: false }])
    const page = text(await TeachersPage())
    expect(page).toContain('Deactivate Pat Doe')
    expect(page).toContain('Activate Lee Fox')
    expect(page.match(/Inactive/g)).toHaveLength(1)
  })

  it('offers Delete only for a teacher without children', async () => {
    prisma.teacher.findMany.mockResolvedValue([
      TEACHER,
      { ...TEACHER, id: 5, name: 'Lee Fox', _count: { students: 3 } },
    ])
    const page = text(await TeachersPage())
    expect(page).toContain('Delete Pat Doe')
    expect(page).not.toContain('Delete Lee Fox')
  })

  it('lets a phone number and an email be tapped', async () => {
    prisma.teacher.findMany.mockResolvedValue([TEACHER])
    const page = html(await TeachersPage())
    expect(page).toContain('href="tel:555-0110"')
    expect(page).toContain('href="mailto:pat@example.org"')
  })
})

describe('the teacher forms', () => {
  it('add a photo box only when editing', async () => {
    prisma.teacher.findUnique.mockResolvedValue({ ...TEACHER, students: [] })
    const fields = ['name', 'email', 'phone', 'bio']
    expect(fieldNames(html(await NewTeacherPage()))).toEqual(fields)
    expect(fieldNames(html(await EditTeacherPage(at('4'))))).toEqual(expect.arrayContaining([...fields, 'profileImageUrl']))
  })

  it('list the children, and how many more there are', async () => {
    const students = [{ id: 1, role: 'Assistant', student: { id: 7, name: "Maeve O'Brien" } }]
    prisma.teacher.findUnique.mockResolvedValue({ ...TEACHER, students, _count: { students: 13 } })
    const page = await EditTeacherPage(at('4'))
    expect(html(page)).toContain('href="/students/7"')
    expect(text(page)).toContain("Maeve O'Brien Assistant")
    expect(text(page)).toContain('and 12 more')
  })
})

describe('the user list', () => {
  const member = (id: string, over = {}) => ({
    role: 'STAFF',
    user: { id, name: null, email: `${id}@example.org`, emailVerified: new Date(), createdAt: new Date(), ...over },
  })

  it('does not offer to remove yourself', async () => {
    prisma.membership.findMany.mockResolvedValue([member('me'), member('ada')])
    const page = text(await UsersPage())
    expect(page).toContain('Remove ada@example.org')
    expect(page).not.toContain('Remove me@example.org')
  })

  it('names whose role each box changes, and shows the role they have', async () => {
    prisma.membership.findMany.mockResolvedValue([member('ada')])
    const page = html(await UsersPage())
    expect(page).toContain('aria-label="Role for ada@example.org"')
    expect(page).toContain('<option value="STAFF" selected="">')
  })

  it('points out an email nobody has confirmed', async () => {
    prisma.membership.findMany.mockResolvedValue([member('ada'), member('new', { emailVerified: null })])
    expect(text(await UsersPage()).match(/Email not verified/g)).toHaveLength(1)
  })
})

describe('Google Forms', () => {
  const connected = (over: object) => mocks.getSettings.mockResolvedValue({ ...SETTINGS, ...over })

  it('keeps the secret off the page while it is off', async () => {
    connected({ googleFormsEnabled: false })
    const page = await GoogleFormsPage()
    expect(html(page)).not.toContain('saved-secret')
    expect(text(page)).toContain('No registrations are accepted.')
    expect(html(page)).toMatch(/name="enabled" value="true"/)
  })

  it('puts the address and secret in the script to paste', async () => {
    const page = html(await GoogleFormsPage())
    expect(page).toContain('WEBHOOK_URL = &quot;https://grace.example.org/api/webhooks/google-forms&quot;')
    expect(page).toContain('WEBHOOK_SECRET = &quot;saved-secret&quot;')
  })

  it('makes a secret the first time, and saves it', async () => {
    connected({ googleFormsWebhookSecret: null })
    expect(html(await GoogleFormsPage())).toContain('made-just-now')
    expect(mocks.updateSettings).toHaveBeenCalledWith({ googleFormsWebhookSecret: 'made-just-now' })
  })

  it('warns when the address is only a path', async () => {
    mocks.linkBase.mockReturnValue(undefined)
    expect(text(await GoogleFormsPage())).toContain('Set NEXTAUTH_URL')
  })

  it.each(['javascript:alert(1)', 'docs.google.com/forms'])('refuses %s as the form, and says why', async (address) => {
    const [, save] = actionsIn(await GoogleFormsPage())
    expect(await save(formOf({ googleFormsUrl: address }))).toBe("The form's address must start with https://")
    expect(mocks.updateSettings).not.toHaveBeenCalled()
  })

  it('saves the form address and the approval choice', async () => {
    const [toggle, save] = actionsIn(await GoogleFormsPage())
    expect(await save(formOf({ googleFormsUrl: ' https://forms.gle/x ' }))).toBeUndefined()
    expect(mocks.updateSettings).toHaveBeenCalledWith({
      googleFormsUrl: 'https://forms.gle/x',
      googleFormsAutoApprove: false,
    })
    await toggle(formOf({ enabled: 'false' }))
    expect(mocks.updateSettings).toHaveBeenLastCalledWith({ googleFormsEnabled: false })
  })
})

describe('the schedule', () => {
  const SESSION = {
    id: 8,
    title: 'Songs',
    start: new Date(2026, 5, 15, 9, 0),
    end: new Date(2026, 5, 15, 9, 45),
    location: 'Main hall',
    group: null,
    notes: 'Bring the drum',
  }

  it('labels every box, so none relies on a hint that disappears', async () => {
    const page = html(await SchedulePage())
    for (const name of fieldNames(page)) expect(page).toContain(`for="${name}"`)
  })

  it('shows when and where each session is', async () => {
    prisma.scheduleSession.findMany.mockResolvedValue([SESSION])
    const page = text(await SchedulePage())
    expect(page).toContain('Mon, Jun 15 9:00 AM – 9:45 AM')
    expect(page).toContain('Main hall')
    expect(page).toContain('Bring the drum')
    expect(page).toContain('Delete Songs')
  })

  it('explains itself when no event is active', async () => {
    mocks.getActiveEvent.mockRejectedValue(new Error('No active event found'))
    expect(text(await SchedulePage())).toContain('Schedule No active event found')
  })
})
