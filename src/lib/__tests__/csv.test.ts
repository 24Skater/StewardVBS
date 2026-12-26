import { afterEach, describe, expect, it, vi } from 'vitest'
import { csvAddress, downloadCsv, toCsv } from '@/lib/csv'

describe('a spreadsheet file', () => {
  it.each([
    ["O'Brien, Maeve", `"O'Brien, Maeve"`],
    ['Maeve "Mae" Byrne', '"Maeve ""Mae"" Byrne"'],
    ['Asthma\nBlue inhaler', '"Asthma\nBlue inhaler"'],
    ['Peanuts', 'Peanuts'],
    [null, ''],
    [undefined, ''],
    [0, '0'],
  ])('keeps %j in one cell', (value, written) => {
    expect(toCsv([[value]])).toBe(written)
  })

  it.each(['=1+1', '@SUM(A1)', '+cmd|calc', '-2+cmd', '\t=1+1'])('never lets %j run as a formula', (value) => {
    expect(toCsv([[value]])).toBe(`'${value}`)
  })

  it('quotes a formula that also has commas', () => {
    expect(toCsv([['=HYPERLINK("https://bad.example","Click")']])).toBe(
      `"'=HYPERLINK(""https://bad.example"",""Click"")"`
    )
  })

  it.each(['+1 (555) 010-0110', '-5', '555-0110'])('leaves %j as it was typed', (value) => {
    expect(toCsv([[value]])).toBe(value)
  })

  it('puts each row on its own line', () => {
    expect(toCsv([['Name', 'Paid'], ['Ada', 'Yes']])).toBe('Name,Paid\nAda,Yes')
  })

  it('makes a link that survives a # or an accent in a name', () => {
    const address = csvAddress([['José #2']])
    expect(address).not.toContain('#')
    expect(decodeURIComponent(address.split(',')[1])).toBe('José #2')
  })
})

describe('downloading', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('hands the browser a named file', () => {
    const link = { href: '', download: '', click: vi.fn() }
    vi.stubGlobal('document', { createElement: () => link })
    downloadCsv('students_2026.csv', [['Ada']])
    expect(link).toMatchObject({ href: csvAddress([['Ada']]), download: 'students_2026.csv' })
    expect(link.click).toHaveBeenCalledOnce()
  })
})
