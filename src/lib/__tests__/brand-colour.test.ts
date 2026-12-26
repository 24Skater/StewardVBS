import { describe, expect, it } from 'vitest'
import { VBS_COLOUR, churchTheme, contrast, parseColour, themeFor } from '../brand-colour'

/** 9 steps a channel: 729 colours across the whole range, corners included. */
const STEPS = [0, 32, 64, 96, 128, 160, 192, 224, 255]
const hex = (...channels: number[]) => `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
const EVERY_COLOUR = STEPS.flatMap((r) => STEPS.flatMap((g) => STEPS.map((b) => hex(r, g, b))))
const SURFACES = ['#FFFFFF', '#FFFBF0', '#F5EED8']

describe('contrast', () => {
  it.each([
    ['#000000', '#FFFFFF', 21],
    ['#FFFFFF', '#000000', 21],
    ['#777777', '#FFFFFF', 4.48],
    ['#1D4ED8', '#1D4ED8', 1],
  ])('between %s and %s is %s, as WCAG works it out', (a, b, ratio) => {
    expect(contrast(a, b)).toBeCloseTo(ratio, 2)
  })
})

describe('reading a colour somebody typed', () => {
  it.each([
    ['#1d4ed8', '#1D4ED8'],
    ['1D4ED8', '#1D4ED8'],
    ['  #1D4ED8 ', '#1D4ED8'],
  ])('takes %s', (typed, colour) => {
    expect(parseColour(typed)).toBe(colour)
  })

  it.each([
    '',
    'blue',
    '#fff',
    '#1D4ED8FF',
    '#1D4EDG',
    '##1D4ED8',
    '#1D4ED8;background:url(//evil.example)',
    '#1D4ED8\n}body{display:none',
    'var(--st-danger)',
  ])('refuses %j', (typed) => {
    expect(parseColour(typed)).toBeNull()
  })
})

describe('the theme made from a church colour', () => {
  it('keeps the words on a button readable, whatever the colour', () => {
    const unreadable = EVERY_COLOUR.filter((colour) => contrast(colour, themeFor(colour)['--st-primaryFg']) < 4.5)
    expect(unreadable).toEqual([])
  })

  it('keeps them readable under the pointer', () => {
    const unreadable = EVERY_COLOUR.map(themeFor).filter(
      (theme) => contrast(theme['--st-primary-hover'], theme['--st-primaryFg']) < 4.5
    )
    expect(unreadable).toEqual([])
  })

  it('changes the button under the pointer', () => {
    const unchanged = EVERY_COLOUR.filter(
      (colour) => contrast(colour, themeFor(colour)['--st-primary-hover']) < 1.1
    )
    expect(unchanged).toEqual([])
  })

  it('shows keyboard focus on every surface', () => {
    const invisible = EVERY_COLOUR.map(themeFor).filter((theme) =>
      SURFACES.some((surface) => contrast(theme['--st-focusRing'], surface) < 3)
    )
    expect(invisible).toEqual([])
  })

  it.each([
    ['a dark blue', '#1E3A8A', '#FFFFFF'],
    ['a yellow', '#FACC15', '#0D1B2E'],
    ['a middle grey, where the brand navy cannot be read', '#767676', '#FFFFFF'],
    ['a red where neither navy nor white can be read', '#E63C3C', '#000000'],
  ])('picks the words for %s', (_name, colour, words) => {
    expect(themeFor(colour)['--st-primaryFg']).toBe(words)
  })

  it('sets both names the brand kit uses for each value', () => {
    const theme = themeFor('#1D4ED8')
    expect(theme['--primary']).toBe('#1D4ED8')
    expect(theme['--primary-fg']).toBe(theme['--st-primaryFg'])
    expect(theme['--fg-on-primary']).toBe(theme['--st-fg-on-primary'])
    expect(theme['--primary-hover']).toBe(theme['--st-primary-hover'])
    expect(theme['--focus-ring']).toBe(theme['--st-focusRing'])
  })

  it('never touches links, body text or the warning colours', () => {
    const names = Object.keys(themeFor('#1D4ED8')).join(' ')
    expect(names).not.toMatch(/link|danger|warning|success|muted|border|surface|bg|--st-fg |--fg /)
  })
})

describe('what a stored colour adds to the page', () => {
  it.each([VBS_COLOUR, VBS_COLOUR.toLowerCase()])('is nothing for %s, the VBS colour', (stored) => {
    expect(churchTheme(stored)).toEqual({})
  })

  it.each(['', 'red', '"}</style><script>'])('is nothing for %j, which is not a colour', (stored) => {
    expect(churchTheme(stored)).toEqual({})
  })

  it('is only ever made of colours', () => {
    Object.values(churchTheme('#1d4ed8')).forEach((value) => expect(value).toMatch(/^#[0-9A-F]{6}$/))
  })

  it('shows the old blue to a church that picks it', () => {
    expect(churchTheme('#2563EB')['--st-primary']).toBe('#2563EB')
  })
})
