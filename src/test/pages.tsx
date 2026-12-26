import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Student } from '@prisma/client'

/** A student with nothing optional filled in. */
export const aStudent = (over: Partial<Student> = {}): Student => ({
  id: 7,
  orgId: 'org-1',
  name: "Maeve O'Brien",
  size: 'YM',
  category: 'Youth',
  categoryId: null,
  profileImageUrl: null,
  profileImage: null,
  dateOfBirth: null,
  grade: null,
  allergies: null,
  medicalNotes: null,
  photoConsent: false,
  notes: null,
  parentName: null,
  parentPhone: null,
  parentEmail: null,
  emergencyContact: null,
  emergencyPhone: null,
  emergencyRelationship: null,
  createdAt: new Date('2026-06-01T12:00:00Z'),
  updatedAt: new Date('2026-06-01T12:00:00Z'),
  ...over,
})

export const html = (node: ReactNode): string => renderToStaticMarkup(<>{node}</>)

/** What a person reads: no tags, no attributes, entities decoded once, as a browser does. */
export const text = (node: ReactNode): string =>
  html(node)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')

type Action = (form?: FormData) => Promise<unknown>

/** Every form action on a page, in reading order, so a test can submit it. */
export function actionsIn(node: ReactNode): Action[] {
  if (Array.isArray(node)) return node.flatMap(actionsIn)
  if (!isValidElement(node)) return []
  const { action, children } = (node as ReactElement<{ action?: unknown; children?: ReactNode }>).props
  return [...(typeof action === 'function' ? [action as Action] : []), ...actionsIn(children)]
}

/** The names a form on this page would submit. */
export const fieldNames = (page: string): string[] =>
  [...page.matchAll(/<(?:input|select|textarea)[^>]* name="([^"]+)"/g)].map(([, name]) => name)

export function formOf(values: Record<string, string>): FormData {
  const form = new FormData()
  Object.entries(values).forEach(([name, value]) => form.set(name, value))
  return form
}

/** Run `check` as a server in another time zone would. Unsetting TZ does not undo it, so it is set back. */
export async function inZone<T>(zone: string, check: () => T | Promise<T>): Promise<T> {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
  process.env.TZ = zone
  try {
    return await check()
  } finally {
    process.env.TZ = timeZone
  }
}
