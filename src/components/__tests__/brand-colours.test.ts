import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Files already moved to Steward Brand. They take every colour from the theme,
 * so a church's own colour can reach them. Add files here as they are rebuilt.
 */
const FINISHED = [
  'src/app/layout.tsx',
  'src/app/admin/layout.tsx',
  'src/components/AdminNav.tsx',
  'src/components/Footer.tsx',
  'src/components/Navigation.tsx',
  'src/components/PhoneBar.tsx',
  'src/components/nav-links.ts',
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
