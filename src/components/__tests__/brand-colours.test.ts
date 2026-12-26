import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Files already moved to Steward Brand. They take every colour from the theme,
 * so a church's own colour can reach them. Add files here as they are rebuilt.
 */
const FINISHED = [
  'src/app/layout.tsx',
  'src/app/admin/layout.tsx',
  'src/app/admin/settings/BrandingForm.tsx',
  'src/app/admin/settings/BrandingPreview.tsx',
  'src/app/admin/settings/LogoField.tsx',
  'src/app/admin/settings/actions.ts',
  'src/app/admin/settings/page.tsx',
  'src/app/students/[id]/badge/BadgeCard.tsx',
  'src/app/students/[id]/badge/page.tsx',
  'src/components/AdminNav.tsx',
  'src/components/Footer.tsx',
  'src/components/FormContactNotice.tsx',
  'src/components/Navigation.tsx',
  'src/components/PhoneBar.tsx',
  'src/components/nav-links.ts',
  'src/app/attendance/page.tsx',
  'src/app/checkin/page.tsx',
  'src/app/students/[id]/edit/page.tsx',
  'src/app/students/[id]/emergency/page.tsx',
  'src/app/students/[id]/events/page.tsx',
  'src/app/students/[id]/page.tsx',
  'src/app/students/[id]/parents/page.tsx',
  'src/app/students/[id]/profile-sections.tsx',
  'src/app/students/[id]/teachers/page.tsx',
  'src/app/students/import/StudentImportForm.tsx',
  'src/app/students/import/page.tsx',
  'src/app/students/new/page.tsx',
  'src/app/students/page.tsx',
  'src/components/ConfirmButton.tsx',
  'src/components/DeleteButton.tsx',
  'src/components/ImageUpload.tsx',
  'src/components/NameLink.tsx',
  'src/components/NoActiveEvent.tsx',
  'src/components/PageHeader.tsx',
  'src/components/RosterFilters.tsx',
  'src/components/Section.tsx',
  'src/components/StudentFields.tsx',
  'src/components/form-fields.tsx',
  'src/components/person.tsx',
  'src/lib/student-contacts.ts',
  'src/app/admin/categories/CategoryFields.tsx',
  'src/app/admin/categories/[id]/page.tsx',
  'src/app/admin/categories/actions.ts',
  'src/app/admin/categories/new/page.tsx',
  'src/app/admin/categories/page.tsx',
  'src/app/admin/events/EventFields.tsx',
  'src/app/admin/events/[id]/page.tsx',
  'src/app/admin/events/actions.ts',
  'src/app/admin/events/new/page.tsx',
  'src/app/admin/events/page.tsx',
  'src/app/admin/integrations/google-forms/CopyButton.tsx',
  'src/app/admin/integrations/google-forms/page.tsx',
  'src/app/admin/page.tsx',
  'src/app/admin/teachers/TeacherFields.tsx',
  'src/app/admin/teachers/[id]/page.tsx',
  'src/app/admin/teachers/actions.ts',
  'src/app/admin/teachers/new/page.tsx',
  'src/app/admin/teachers/page.tsx',
  'src/app/admin/users/page.tsx',
  'src/app/billing/required/page.tsx',
  'src/app/dashboard/page.tsx',
  'src/app/error.tsx',
  'src/app/page.tsx',
  'src/app/reports/attendance/AttendanceReportBuilder.tsx',
  'src/app/reports/attendance/page.tsx',
  'src/app/reports/enrollment/page.tsx',
  'src/app/reports/layout.tsx',
  'src/app/reports/page.tsx',
  'src/app/reports/schedule/page.tsx',
  'src/app/reports/students/StudentReportBuilder.tsx',
  'src/app/reports/students/fields.ts',
  'src/app/reports/students/page.tsx',
  'src/app/schedule/actions.ts',
  'src/app/schedule/page.tsx',
  'src/components/ActionForm.tsx',
  'src/components/Bars.tsx',
  'src/components/CategorySelect.tsx',
  'src/components/ColorPicker.tsx',
  'src/components/PrintButton.tsx',
  'src/components/ReportActions.tsx',
  'src/components/RoleSelect.tsx',
  'src/components/Stat.tsx',
]

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const HARDCODED = new RegExp(`-(?:(?:${PALETTE})-\\d{2,3}|white|black)\\b|#[0-9a-f]{3,8}\\b`, 'gi')

const hardcodedIn = (source: string) => source.match(HARDCODED) ?? []

describe('files moved to Steward Brand', () => {
  it.each(FINISHED)('%s has no colour of its own', (file) => {
    expect(hardcodedIn(readFileSync(file, 'utf8'))).toEqual([])
  })
})

describe('the check itself', () => {
  it.each(['bg-gray-900', 'hover:text-white', 'border-blue-50', 'text-[#E8B847]', '#fff'])('catches %s', (name) => {
    expect(hardcodedIn(`className="${name}"`)).toHaveLength(1)
  })

  it.each(['bg-primary', 'text-muted', 'border-border', 'whitespace-nowrap', 'href="#main"'])('allows %s', (name) => {
    expect(hardcodedIn(`className="${name}"`)).toEqual([])
  })
})
