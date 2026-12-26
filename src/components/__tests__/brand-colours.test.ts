import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Every screen takes its colours from the theme, so a church's own colour
 * reaches all of them. Two marks keep colours that belong to somebody else.
 */
const FIXED_BY_THEIR_OWNERS = 'provider-icons.tsx'

const SCREENS = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.tsx') && !file.includes('__tests__') && !file.endsWith(FIXED_BY_THEIR_OWNERS))

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const HARDCODED = new RegExp(`-(?:(?:${PALETTE})-\\d{2,3}|white|black)\\b|#[0-9a-f]{3,8}\\b|\\[var\\(--st-`, 'gi')

const hardcodedIn = (source: string) => source.match(HARDCODED) ?? []

describe('every screen', () => {
  it('is looked at', () => {
    for (const file of ['app/layout.tsx', 'app/auth/signin/page.tsx', 'components/AuthCard.tsx']) {
      expect(SCREENS).toContain(file)
    }
  })

  it.each(SCREENS)('%s has no colour of its own', (file) => {
    expect(hardcodedIn(readFileSync(`src/${file}`, 'utf8'))).toEqual([])
  })
})

describe('the check itself', () => {
  it.each(['bg-gray-900', 'hover:text-white', 'border-blue-50', 'text-[#E8B847]', '#fff', 'bg-[var(--st-bg)]'])('catches %s', (name) => {
    expect(hardcodedIn(`className="${name}"`)).toHaveLength(1)
  })

  it.each(['bg-primary', 'text-muted', 'border-border', 'whitespace-nowrap', 'href="#main"'])('allows %s', (name) => {
    expect(hardcodedIn(`className="${name}"`)).toEqual([])
  })
})
