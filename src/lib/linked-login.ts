import 'server-only'
import { prisma } from './prisma'

type Addressed = { email?: string | null }

/** Whether a provider login now carries an address that is not the account's. */
export function isForeignLogin(user: Addressed, profile?: Addressed): boolean {
  return Boolean(
    profile?.email && user.email && profile.email.toLowerCase() !== user.email.toLowerCase(),
  )
}

/**
 * The address in an ID token. The signature is not checked: the token comes from
 * our own Account row, written from the provider's answer when the login was
 * linked, and nothing a visitor sends reaches it.
 */
function addressIn(idToken: string): string | null {
  try {
    const claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'))
    return typeof claims.email === 'string' ? claims.email.toLowerCase() : null
  } catch {
    return null
  }
}

/**
 * Tells somebody whose address changed at the provider from somebody else's
 * login attached to the account: only the first carried this address when linked.
 * Auth.js writes the row once, at linking, and never updates it.
 */
export async function wasLinkedWithAddress(
  account: { provider: string; providerAccountId: string },
  email: string,
): Promise<boolean> {
  const { provider, providerAccountId } = account
  const row = await prisma.account.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    select: { id_token: true },
  })
  return Boolean(row?.id_token) && addressIn(row!.id_token!) === email.toLowerCase()
}
