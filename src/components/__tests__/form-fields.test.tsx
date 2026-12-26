import { describe, expect, it } from 'vitest'
import { CheckboxField, SelectField, TextareaField, TextField } from '@/components/form-fields'
import StudentFields from '@/components/StudentFields'
import { aStudent, fieldNames, html, text } from '@/test/pages'

const CATEGORIES = [{ name: 'Youth' }, { name: 'Jovenes' }]

const tag = (page: string, name: string): string =>
  page.match(new RegExp(`<(?:input|select|textarea)[^>]* name="${name}"[^>]*>`))?.[0] ?? ''

const selected = (page: string, name: string): string | undefined =>
  page
    .match(new RegExp(`<select[^>]* name="${name}".*?</select>`))?.[0]
    .match(/<option(?: value="[^"]*")? selected="">([^<]*)/)?.[1]

describe('labelled fields', () => {
  it.each([
    ['TextField', <TextField key="f" name="grade" label="Grade" />],
    ['TextareaField', <TextareaField key="f" name="grade" label="Grade" />],
    [
      'SelectField',
      <SelectField key="f" name="grade" label="Grade">
        <option>1st</option>
      </SelectField>,
    ],
  ])('%s joins its label to its control', (_, field) => {
    const page = html(field)

    expect(page).toContain('for="grade"')
    expect(tag(page, 'grade')).toContain('id="grade"')
  })

  it('marks a required field for the browser and for the reader', () => {
    const page = html(<TextField name="name" label="Full Name" required />)

    expect(tag(page, 'name')).toContain('required=""')
    expect(page).toMatch(/Full Name<span[^>]*>\*</)
  })

  it('ties help text to the control', () => {
    const page = html(<TextField name="grade" label="Grade" helpText="As of September" />)

    expect(tag(page, 'grade')).toContain('aria-describedby="grade-description"')
    expect(page).toContain('id="grade-description"')
  })

  it('passes the input type through, so phones open the right keyboard', () => {
    expect(tag(html(<TextField name="phone" label="Phone" type="tel" />), 'phone')).toContain('type="tel"')
  })

  it('uses the browser select, which opens the phone picker', () => {
    const page = html(
      <SelectField name="size" label="Size" defaultValue="YL">
        <option>YM</option>
        <option>YL</option>
      </SelectField>
    )

    expect(selected(page, 'size')).toBe('YL')
  })

  it('makes the whole checkbox line a tap target', () => {
    const page = html(<CheckboxField name="photoConsent" label="Photo consent" defaultChecked />)

    expect(page).toMatch(/^<label[^>]*min-h-11/)
    expect(tag(page, 'photoConsent')).toContain('checked=""')
  })
})

describe('StudentFields', () => {
  it('has every field exactly once, because a name is also an id', () => {
    const names = fieldNames(html(<StudentFields categories={CATEGORIES} />))

    expect(new Set(names).size).toBe(names.length)
    expect(names).toEqual([
      'name',
      'category',
      'size',
      'dateOfBirth',
      'grade',
      'parentName',
      'parentPhone',
      'parentEmail',
      'emergencyContact',
      'emergencyPhone',
      'emergencyRelationship',
      'allergies',
      'medicalNotes',
      'photoConsent',
      'notes',
    ])
  })

  it('starts a new student at a medium shirt, no category and no photo consent', () => {
    const page = html(<StudentFields categories={CATEGORIES} />)

    expect(selected(page, 'size')).toBe('YM')
    expect(selected(page, 'category')).toBeUndefined()
    expect(tag(page, 'photoConsent')).not.toContain('checked')
  })

  it('requires only the name and the category', () => {
    const page = html(<StudentFields categories={CATEGORIES} />)
    const required = fieldNames(page).filter((name) => tag(page, name).includes('required=""'))

    expect(required).toEqual(['name', 'category'])
  })

  it('fills in what is saved', () => {
    const page = html(
      <StudentFields
        categories={CATEGORIES}
        student={aStudent({
          category: 'Jovenes',
          size: 'AL',
          grade: '3rd',
          dateOfBirth: new Date('2017-03-09T00:00:00Z'),
          allergies: 'Peanuts',
          medicalNotes: 'Inhaler in bag',
          photoConsent: true,
          emergencyPhone: '555-0110',
        })}
      />
    )

    expect(selected(page, 'category')).toBe('Jovenes')
    expect(selected(page, 'size')).toBe('AL')
    expect(tag(page, 'grade')).toContain('value="3rd"')
    expect(tag(page, 'dateOfBirth')).toContain('value="2017-03-09"')
    expect(tag(page, 'emergencyPhone')).toContain('value="555-0110"')
    expect(tag(page, 'photoConsent')).toContain('checked=""')
    expect(page).toContain('>Peanuts</textarea>')
    expect(page).toContain('>Inhaler in bag</textarea>')
  })

  it('keeps a category and size that are no longer offered, instead of changing them on save', () => {
    const page = html(
      <StudentFields categories={CATEGORIES} student={aStudent({ category: 'Toddlers', size: '4T' })} />
    )

    expect(selected(page, 'category')).toBe('Toddlers')
    expect(selected(page, 'size')).toBe('4T')
  })

  it('sends a category exactly as saved, double spaces included', () => {
    const page = html(<StudentFields categories={CATEGORIES} student={aStudent({ category: 'Grade 1  Boys' })} />)

    expect(page).toContain('value="Grade 1  Boys" selected=""')
  })

  it('does not list a current category twice', () => {
    const page = html(<StudentFields categories={CATEGORIES} student={aStudent()} />)

    expect(page.match(/<option[^>]*>Youth</g)).toHaveLength(1)
  })

  it('puts extra blocks after the basic information', () => {
    const words = text(
      <StudentFields categories={CATEGORIES}>
        <p>Photo goes here</p>
      </StudentFields>
    )

    expect(words.indexOf('Photo goes here')).toBeGreaterThan(words.indexOf('Shirt Size'))
    expect(words.indexOf('Photo goes here')).toBeLessThan(words.indexOf('Parent/Guardian Information'))
  })
})
