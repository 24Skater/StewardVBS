import { describe, expect, it } from 'vitest'
import { emergencyContactsOf, parentsOf } from '@/lib/student-contacts'

const listedContact = {
  id: 1,
  name: 'Aunt May',
  relationship: 'Aunt',
  phone: '555-0100',
  altPhone: '555-0101',
}

const listedParent = {
  id: 1,
  name: 'Dana Reyes',
  relationship: 'Mother',
  phone: '555-0102',
  email: 'dana@example.com',
  isPrimary: true,
  canPickup: true,
}

const noFormContact = {
  emergencyContact: null,
  emergencyPhone: null,
  emergencyRelationship: null,
}

const noFormParent = { parentName: null, parentPhone: null, parentEmail: null }

describe('emergencyContactsOf', () => {
  it('returns the managed list when there is one', () => {
    const contacts = emergencyContactsOf({
      emergencyContacts: [listedContact],
      emergencyContact: 'Old Name',
      emergencyPhone: '555-0199',
      emergencyRelationship: 'Uncle',
    })

    expect(contacts).toEqual([listedContact])
  })

  it('falls back to the contact typed on the student form', () => {
    const contacts = emergencyContactsOf({
      emergencyContacts: [],
      emergencyContact: 'Grandma Jo',
      emergencyPhone: '555-0110',
      emergencyRelationship: 'Grandparent',
    })

    expect(contacts).toMatchObject([
      { name: 'Grandma Jo', phone: '555-0110', relationship: 'Grandparent', altPhone: null },
    ])
  })

  it('keeps a phone number that has no name, because it can still be called', () => {
    const contacts = emergencyContactsOf({
      ...noFormContact,
      emergencyContacts: [],
      emergencyPhone: '555-0110',
    })

    expect(contacts).toMatchObject([{ name: 'Name not given', phone: '555-0110' }])
  })

  it('keeps a name that has no phone number', () => {
    const contacts = emergencyContactsOf({
      ...noFormContact,
      emergencyContacts: [],
      emergencyContact: 'Grandma Jo',
    })

    expect(contacts).toMatchObject([{ name: 'Grandma Jo', phone: null }])
  })

  it('is empty when neither place has a contact, so the page can warn', () => {
    expect(emergencyContactsOf({ ...noFormContact, emergencyContacts: [] })).toEqual([])
  })

  it('does not count a relationship alone as a contact', () => {
    const contacts = emergencyContactsOf({
      ...noFormContact,
      emergencyContacts: [],
      emergencyRelationship: 'Aunt',
    })

    expect(contacts).toEqual([])
  })
})

describe('a contact from the form', () => {
  it('is marked, and one from a list is not', () => {
    const typed = { ...noFormContact, ...noFormParent, emergencyPhone: '555-0110', parentName: 'Sam Lee' }

    expect(emergencyContactsOf({ ...typed, emergencyContacts: [] })[0].fromForm).toBe(true)
    expect(parentsOf({ ...typed, parents: [] })[0].fromForm).toBe(true)
    expect(emergencyContactsOf({ ...typed, emergencyContacts: [listedContact] })[0].fromForm).toBeUndefined()
    expect(parentsOf({ ...typed, parents: [listedParent] })[0].fromForm).toBeUndefined()
  })
})

describe('parentsOf', () => {
  it('returns the managed list when there is one', () => {
    const parents = parentsOf({ ...noFormParent, parentName: 'Old Name', parents: [listedParent] })

    expect(parents).toEqual([listedParent])
  })

  it('falls back to the parent typed on the student form', () => {
    const parents = parentsOf({
      parents: [],
      parentName: 'Sam Lee',
      parentPhone: '555-0120',
      parentEmail: 'sam@example.com',
    })

    expect(parents).toMatchObject([{ name: 'Sam Lee', phone: '555-0120', email: 'sam@example.com' }])
  })

  it('never says a parent from the form may collect the child, because the form does not ask', () => {
    const [parent] = parentsOf({ ...noFormParent, parents: [], parentName: 'Sam Lee' })

    expect(parent.canPickup).toBe(false)
  })

  it.each([
    ['phone', { parentPhone: '555-0120' }],
    ['email', { parentEmail: 'sam@example.com' }],
  ])('keeps a %s that has no name', (_, given) => {
    expect(parentsOf({ ...noFormParent, ...given, parents: [] })).toMatchObject([{ name: 'Name not given' }])
  })

  it('is empty when neither place has a parent', () => {
    expect(parentsOf({ ...noFormParent, parents: [] })).toEqual([])
  })
})
