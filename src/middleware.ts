import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { addSecurityHeaders } from '@/lib/security-headers'
import { extractTenantSlug, ORG_SLUG_HEADER } from '@/lib/platform-domain'
import { gateFor } from '@/lib/platform/request-gate'

/**
 * A staff surface needs a session before it renders.
 *
 * The path table lives in lib/platform/request-gate.ts rather than here,
 * because it is also what decides which requests the entitlement layers care
 * about, and two copies of that list would drift. A pure function is also
 * testable without standing up Next.js and a session, which a middleware is
 * not.
 *
 * Matching is on a segment boundary there, so `/studentsomething` is not under
 * `/students` — the version this replaced used a bare `startsWith`.
 */
function isProtectedRoute(pathname: string): boolean {
  return gateFor(pathname).gate === 'session-required'
}

function sessionCookieNames(request: NextRequest): string[] {
  const names = request.cookies.getAll().map((cookie) => cookie.name)
  return names.filter((name) => name.includes('authjs.session-token'))
}

export function middleware(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')

  // Redirect unauthenticated users away from protected routes
  if (isProtectedRoute(pathname)) {
    // A large session is split into cookies ending .0, .1 and so on.
    if (!sessionCookieNames(request).length) {
      const signinUrl = new URL('/auth/signin', request.url)
      // A path, not request.url: behind a proxy that names the address the server listens on.
      signinUrl.searchParams.set('callbackUrl', request.nextUrl.pathname + request.nextUrl.search)
      return NextResponse.redirect(signinUrl)
    }
  }

  // Auth.js attaches a new provider login to whoever's session comes with the
  // callback, so one session would be enough to add a lasting second way in.
  const hidden = pathname.startsWith('/api/auth/callback/') ? sessionCookieNames(request) : []
  for (const name of hidden) request.cookies.delete(name)

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('x-request-id', crypto.randomUUID())

  // Which church this request is for, taken from the host it arrived on.
  //
  // Stripped first, then set: a client that sends the header itself must not be
  // able to choose its own church. Only the hostname decides, and the hostname
  // is the one thing the browser cannot forge past the edge.
  //
  // The database lookup that turns this slug into a church id happens in Node,
  // in lib/org-resolve.ts — middleware runs on the Edge runtime, which has no
  // Prisma. A self-hosted install has no root domain, sets no header, and
  // resolves its sole church there instead.
  requestHeaders.delete(ORG_SLUG_HEADER)
  const slug = extractTenantSlug(request.headers.get('host'))
  if (slug) requestHeaders.set(ORG_SLUG_HEADER, slug)

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  })

  // Auth.js cannot clear pieces it was not shown, and would join them to the new
  // session. Its own cookies are written after these, so they win.
  for (const name of hidden.filter((cookie) => /\.\d+$/.test(cookie))) {
    const secure = name.startsWith('__Secure-') ? '; Secure' : ''
    response.headers.append('set-cookie', `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`)
  }

  return addSecurityHeaders(response, nonce)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
