/**
 * Provider sign-in on a hosted church's own address.
 *
 * Google, Microsoft and Steward ID return only to registered addresses, and with
 * NEXTAUTH_URL set Auth.js always names the main one, while the PKCE cookie stays
 * on the church's address. So the church names itself in `state`, and the main
 * address hands the person back to that church's callback to finish there.
 *
 * `state` is not signed: it can only name a church we have, and a code finishes
 * nowhere but in the browser holding the cookie the sign-in began with.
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
  return Response.redirect(`${siteOrigin(church.slug, main)}${pathname}${search}`, 302)
}

/** Auth.js sends errors to the main address, where there is no church to show them for. */
function keepAtChurch(response: Response, main: string, church: string): Response {
  const location = response.headers.get('location')
  const { origin } = new URL(main)
  if (!location?.startsWith(`${origin}/`)) return response
  const headers = new Headers(response.headers)
  headers.set('location', church + location.slice(origin.length))
  return new Response(response.body, { status: response.status, headers })
}

export async function churchSignIn(request: NextRequest, handle: Handler): Promise<Response> {
  // The address Auth.js puts in place of the request's own.
  const main = process.env.AUTH_URL || process.env.NEXTAUTH_URL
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
