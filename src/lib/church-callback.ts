/**
 * Provider sign-in on a hosted church's own address.
 *
 * Google, Microsoft and Steward ID return only to registered addresses, and with
 * NEXTAUTH_URL set Auth.js always names the main one, while the PKCE cookie stays
 * on the church's address. So the church names itself in `state`, and the main
 * address hands the person back to that church's callback to finish there.
 *
 * `state` is not signed: it can only name a church we have, and a code finishes
 * only in the browser holding the cookies its sign-in began with. PKCE binds them
 * to the code where the provider enforces it; the nonce in the ID token binds them
 * even where it does not (auth-config.ts asks for both).
 */
import 'server-only'
import { NextRequest } from 'next/server'
import { orgForSlug } from './org-resolve'
import { ORG_SLUG_HEADER, rootDomain, siteOrigin } from './platform-domain'

const PROVIDER_ROUTE = /^\/api\/auth\/(signin|callback)\/(auth0|google|microsoft-entra-id)$/

type Handler = (request: NextRequest) => Promise<Response>

/** The church's callback, when the main address was handed one that names a church. */
async function handOn(request: NextRequest, main: string): Promise<Response | null> {
  const state = request.nextUrl.searchParams.get('state')
  // Only the shape of a slug reaches the database, or builds a hostname.
  if (!state || !/^[a-z0-9-]{1,63}$/.test(state)) return null
  const church = await orgForSlug(state)
  if (!church) return null
  const { pathname, search } = request.nextUrl
  const location = `${siteOrigin(church.slug, main)}${pathname}${search}`
  // It carries a sign-in code.
  return new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store' } })
}

/** The `url` Auth.js answers with, in place of a redirect, to a button that asks for it. */
async function answeredUrl(response: Response): Promise<string | null> {
  if (!response.headers.get('content-type')?.includes('application/json')) return null
  const body = await response.clone().json().catch(() => null)
  return typeof body?.url === 'string' ? body.url : null
}

/** Auth.js sends errors to the main address, where there is no church to show them for. */
async function keepAtChurch(response: Response, main: string, church: string): Promise<Response> {
  const { origin } = new URL(main)
  const moved = (url: string | null) =>
    url === origin || url?.startsWith(`${origin}/`) ? church + url.slice(origin.length) : null
  const location = moved(response.headers.get('location'))
  const url = moved(await answeredUrl(response))
  if (!location && !url) return response

  const headers = new Headers(response.headers)
  if (location) headers.set('location', location)
  if (url) headers.delete('content-length')
  const body = url ? JSON.stringify({ url }) : response.body
  return new Response(body, { status: response.status, headers })
}

export async function churchSignIn(request: NextRequest, handle: Handler): Promise<Response> {
  // The address Auth.js puts in place of the request's own.
  const main = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL
  if (!rootDomain() || !main) return handle(request)

  const [, action, provider] = request.nextUrl.pathname.match(PROVIDER_ROUTE) ?? []
  // Set by the middleware from the Host header, never by the visitor.
  const slug = request.headers.get(ORG_SLUG_HEADER)
  if (!slug) {
    const handedOn = action === 'callback' && provider ? await handOn(request, main) : null
    return handedOn ?? handle(request)
  }

  let forwarded = request
  if (action === 'signin') {
    const url = new URL(request.url)
    url.searchParams.set('state', slug)
    forwarded = new NextRequest(url, request)
  }
  return keepAtChurch(await handle(forwarded), main, siteOrigin(slug, main)!)
}
