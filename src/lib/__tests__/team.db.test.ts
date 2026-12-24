/**
 * Against a real database, because a mock cannot lose a race. Skipped without
 * TEST_DATABASE_URL; CI sets it.
 */
import { describe, it, expect, afterAll } from 'vitest'
import { runInOrg } from '../org-context'
import { unscopedPrisma as db } from '../prisma-unscoped'
import { changeRole, removeMember, sentenceIfRefused } from '../team'

describe.skipIf(!process.env.TEST_DATABASE_URL)('changing the team', () => {
  const orgIds: string[] = []
  const userIds: string[] = []
  let made = 0

  async function member(orgId: string, role: 'ADMIN' | 'STAFF') {
    const email = `team-${Date.now()}-${++made}@example.org`
    const user = await db.user.create({ data: { email } })
    userIds.push(user.id)
    await db.membership.create({ data: { userId: user.id, orgId, role } })
    return user
  }

  async function church() {
    const slug = `team-${Date.now()}-${orgIds.length}`
    await db.org.create({ data: { id: slug, slug, name: slug } })
    orgIds.push(slug)
    const [ada, bo] = [await member(slug, 'ADMIN'), await member(slug, 'ADMIN')]
    return { here: { orgId: slug, slug }, ada, bo }
  }

  const invite = (orgId: string, email: string, invitedBy: string, role: 'ADMIN' | 'STAFF' = 'STAFF') =>
    db.invitation.create({
      data: { orgId, email, invitedBy, role, token: `${orgId}-${email}-${++made}`, expiresAt: new Date(Date.now() + 60_000) },
    })

  const admins = (orgId: string) => db.membership.count({ where: { orgId, role: 'ADMIN' } })
  const openInvitations = async (orgId: string) =>
    (await db.invitation.findMany({ where: { orgId }, orderBy: { email: 'asc' } })).map((row) => row.email)

  afterAll(async () => {
    const mine = { where: { orgId: { in: orgIds } } }
    await db.auditLog.deleteMany(mine)
    await db.invitation.deleteMany(mine)
    await db.membership.deleteMany(mine)
    await db.org.deleteMany({ where: { id: { in: orgIds } } })
    await db.user.deleteMany({ where: { id: { in: userIds } } })
  })

  it.each([
    ['remove', (actor: string, target: string) => removeMember(actor, target)],
    ['demote', (actor: string, target: string) => changeRole(actor, target, 'STAFF')],
  ])('leaves one administrator when two %s each other at once', async (_name, change) => {
    for (let round = 0; round < 8; round++) {
      const { here, ada, bo } = await church()
      const said = await runInOrg(here, () =>
        Promise.all([
          sentenceIfRefused(() => change(ada.id, bo.id)),
          sentenceIfRefused(() => change(bo.id, ada.id)),
        ]),
      )

      expect(await admins(here.orgId)).toBe(1)
      expect(said.filter(Boolean)).toHaveLength(1)
    }
  })

  it.each([
    ['removing yourself', (ada: string) => removeMember(ada, ada), /yourself/],
    ['demoting yourself', (ada: string) => changeRole(ada, ada, 'STAFF'), /your own/],
    ['removing a stranger', (ada: string) => removeMember(ada, 'nobody'), /not on your team/],
  ])('refuses %s with a sentence', async (_name, change, sentence) => {
    const { here, ada } = await church()
    await expect(runInOrg(here, () => sentenceIfRefused(() => change(ada.id)))).resolves.toMatch(sentence)
    expect(await admins(here.orgId)).toBe(2)
  })

  it('is refused to somebody who is not an administrator', async () => {
    const { here, ada } = await church()
    const staff = await member(here.orgId, 'STAFF')

    await expect(runInOrg(here, () => removeMember(staff.id, ada.id))).rejects.toThrow()
    await expect(runInOrg(here, () => changeRole(staff.id, ada.id, 'STAFF'))).rejects.toThrow()
    expect(await admins(here.orgId)).toBe(2)
  })

  it('logs a removal, and takes the open invitations to and from that person with it', async () => {
    const { here, ada, bo } = await church()
    const other = await church()
    await invite(here.orgId, bo.email, ada.id)
    await invite(here.orgId, 'by-bo@example.org', bo.id)
    await invite(here.orgId, 'by-ada@example.org', ada.id)
    await invite(other.here.orgId, bo.email, other.ada.id)

    await runInOrg(here, () => removeMember(ada.id, bo.id))

    expect(await openInvitations(here.orgId)).toEqual(['by-ada@example.org'])
    expect(await openInvitations(other.here.orgId)).toEqual([bo.email])
    const log = await db.auditLog.findFirst({ where: { orgId: here.orgId, action: 'USER_REMOVED' } })
    expect(log).toMatchObject({ userId: ada.id, resourceId: bo.id, details: { targetUserEmail: bo.email, oldRole: 'ADMIN' } })
  })

  it('takes a demoted administrator’s invitations for new administrators, and no others', async () => {
    const { here, ada, bo } = await church()
    await invite(here.orgId, 'boss@example.org', bo.id, 'ADMIN')
    await invite(here.orgId, 'help@example.org', bo.id, 'STAFF')

    await runInOrg(here, () => changeRole(ada.id, bo.id, 'STAFF'))

    expect(await openInvitations(here.orgId)).toEqual(['help@example.org'])
  })
})
