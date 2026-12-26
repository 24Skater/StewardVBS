/**
 * POST /api/internal/provision
 *
 * Called by the Steward console when a church signs up for VBS. It creates this
 * app's tenant root and nothing else — the console owns identity, billing and
 * entitlements, and this app owns its own schema.
 *
 * Two properties the console depends on:
 *
 * 1. **`Org.id` is the console's `orgId`.** Not a mapping table, not a foreign
 *    key — the same value. One church has one id across all four Steward apps,
 *    forever, and it is minted by the console.
 * 2. **Idempotent by `orgId`.** The console retries with backoff, so a second
 *    call for a church that already exists must succeed and change nothing.
 *    That is what makes retrying safe rather than merely tolerable.
 *
 * `ownerEmail` gets an open administrator invitation and no account: whoever
 * reads that address takes it up by signing in (lib/join-church.ts). Nothing
 * here looks the address up, so the answer cannot say whether it has one.
 *
 * There is deliberately no DNS or certificate work here. The wildcard record
 * and wildcard certificate already resolve the tenant host for this product.
 */

import { type NextRequest, NextResponse, after } from 'next/server'
import { z } from 'zod'
import { deliverInvitation, mailWait } from '@/lib/invite-email'
import { logger } from '@/lib/logger'
import { mailErrorFields } from '@/lib/mail'
import { runInOrg } from '@/lib/org-context'
import { checkEntitlement } from '@/lib/platform/entitlements'
import { OWNER_INVITER_NAME, inviteOwner, isReserved } from '@/lib/platform/invite-owner'
import { unscopedPrisma } from '@/lib/prisma-unscoped'
import { isPlatformRequest } from '@/lib/platform/service-token'
import { checkSlugFormat } from '@/lib/platform/slug'
import { lockTeam } from '@/lib/team'

export const dynamic = 'force-dynamic'

const provisionSchema = z.object({
  orgId: z.string().uuid(),
  slug: z.string().min(2).max(31),
  organizationName: z.string().min(1).max(200),
  ownerEmail: z
    .string()
    .email()
    .refine((email) => !isReserved(email), 'That address cannot own a church')
    .optional(),
})

export async function POST(req: NextRequest) {
  if (!isPlatformRequest(req.headers.get('authorization'))) {
    return NextResponse.json({ state: 'failed', error: 'unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ state: 'failed', error: 'invalid_json' }, { status: 400 })
  }

  const parsed = provisionSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { state: 'failed', error: 'invalid_request', detail: parsed.error.issues[0]?.message },
      { status: 400 }
    )
  }

  const { orgId, organizationName } = parsed.data
  const slug = parsed.data.slug.trim().toLowerCase()

  if (!checkSlugFormat(slug)) {
    return NextResponse.json({ state: 'failed', error: 'invalid_slug' }, { status: 400 })
  }

  const ownerEmail = parsed.data.ownerEmail?.toLowerCase()

  try {
    // A revoked church gets no way in.
    const access = ownerEmail ? await checkEntitlement(orgId, false) : null
    const owner = access && !access.allow && access.reason === 'revoked' ? undefined : ownerEmail

    // The unscoped client, because this is the call that brings the tenant into
    // existence: there is no church in context yet to be scoped to.
    const done = await unscopedPrisma.$transaction(async (tx) => {
      // One at a time per church, calls and team changes alike: two calls could
      // each find no church and both make it.
      await lockTeam(tx, orgId)
      const select = { id: true, slug: true } as const
      // An existing church is left as it is: the console may be retrying after a
      // response it never received, and a retry must not rename a church
      // somebody has since renamed themselves.
      let org = await tx.org.findUnique({ where: { id: orgId }, select })
      const created = !org
      if (!org) {
        if (await tx.org.findUnique({ where: { slug }, select: { id: true } })) return null
        org = await tx.org.create({
          // A settings row from the start, so every settings page renders real
          // defaults rather than having to cope with null on first load.
          data: { id: orgId, slug, name: organizationName, settings: { create: {} } },
          select,
        })
      }
      const invitation = owner ? await inviteOwner(tx, org.id, owner) : null
      return { org, created, invitation }
    })

    if (!done) return slugTaken(slug)

    const { org, created, invitation } = done
    if (invitation) {
      // After the answer: the console must not wait on a mail server.
      after(() =>
        runInOrg({ orgId: org.id, slug: org.slug }, async () => {
          try {
            const wait = await mailWait(invitation.email)
            const { delivery } = await deliverInvitation(invitation, OWNER_INVITER_NAME, wait)
            // By church, never by address: the operator can ask the console to send it again.
            if (delivery !== 'sent') {
              logger.warn({ delivery, orgId: org.id }, 'The owner invitation was not emailed')
            }
          } catch (error) {
            logger.error({ ...mailErrorFields(error), orgId: org.id }, 'Failed to send the owner invitation')
          }
        }),
      )
    }

    return NextResponse.json({ state: 'ready', orgId: org.id, created }, { status: created ? 201 : 200 })
  } catch (error) {
    // Another church took the slug between the look and the create. Any other
    // clash is worth the console's retry.
    const { code, meta } = error as { code?: string; meta?: { target?: string[] } }
    if (code === 'P2002' && meta?.target?.includes('slug')) return slugTaken(slug)
    // Not the error itself: a database error can quote the address.
    logger.error(mailErrorFields(error), 'Provisioning failed')
    return NextResponse.json({ state: 'failed', error: 'server_error' }, { status: 500 })
  }
}

/**
 * 409, not 500: a permanent condition the console must not retry into. Its
 * classifier fails fast on any 4xx other than 429, which surfaces the collision
 * to the operator instead of burning the retry budget.
 */
function slugTaken(slug: string) {
  return NextResponse.json(
    { state: 'failed', error: 'slug_taken', detail: `The slug "${slug}" is already in use.` },
    { status: 409 }
  )
}
