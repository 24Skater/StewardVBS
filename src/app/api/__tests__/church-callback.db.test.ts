/**
 * A provider sign-in on a hosted church's own address, through the real route and
 * the real Auth.js handlers. The identity providers are stubs. Skipped without
 * TEST_DATABASE_URL; CI sets it.
 */
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'

const { at, stub } = vi.hoisted(() => {
  Object.assign(process.env, {
    PLATFORM_ROOT_DOMAIN: 'example.test',
    NEXTAUTH_SECRET: 'church-callback-test-secret',
    NEXTAUTH_URL: 'https://www-stewardvbs.app.example.test',
    AUTH0_ISSUER: 'https://id.example.test',
    AUTH0_CLIENT_ID: 'vbs',
    AUTH0_CLIENT_SECRET: 'stub',
    GOOGLE_CLIENT_ID: 'g',
    GOOGLE_CLIENT_SECRET: 'stub',
    AZURE_AD_CLIENT_ID: 'm',
    AZURE_AD_CLIENT_SECRET: 'stub',
    AZURE_AD_TENANT_ID: 'tenant',
  })
  return { at: { slug: '' }, stub: { nonce: undefined as string | undefined } }
})

vi.mock('next/headers', () => ({
  headers: async () => new Headers(at.slug ? { 'x-steward-org-slug': at.slug } : {}),
}))

import { SignJWT, generateKeyPair } from 'jose'
import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/auth/[...nextauth]/route'
import { unscopedPrisma as db } from '@/lib/prisma-unscoped'
import { churchSignIn } from '@/lib/church-callback'
import { extractTenantSlug } from '@/lib/platform-domain'
import { middleware } from '@/middleware'

const MAIN = 'https://www-stewardvbs.app.example.test'
const run = `t237-${Date.now()}`
const email = `${run}@example.org`
const slugA = `${run}-a`
const slugB = `${run}-b`
const hostOf = (slug: string) => `${slug}-stewardvbs.app.example.test`
const orgIds = [crypto.randomUUID(), crypto.randomUUID()]
const PROVIDERS = ['auth0', 'google', 'microsoft-entra-id']

/** Discovery for all three providers, and Steward ID's token endpoint. */
async function stubProviders() {
  const { privateKey } = await generateKeyPair('RS256')
  const idToken = () =>
    new SignJWT({ email, email_verified: true, nonce: stub.nonce })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer('https://id.example.test')
      .setAudience('vbs')
      .setSubject(run)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey)
  const tokenRequests: URLSearchParams[] = []
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.pathname.endsWith('/token')) {
      tokenRequests.push(new URLSearchParams(String(init?.body)))
      return Response.json({ access_token: 'a', token_type: 'bearer', id_token: await idToken() })
    }
    const issuer = `${url.origin}${url.pathname.replace('/.well-known/openid-configuration', '')}`
    return Response.json({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      userinfo_endpoint: `${issuer}/userinfo`,
    })
  })
  return tokenRequests
}

/** A browser at one address. Each address keeps its own cookies. */
function browser(slug: string | null) {
  const host = slug ? hostOf(slug) : new URL(MAIN).host
  const jar = new Map<string, string>()
  return {
    jar,
    async send(path: string, body?: Record<string, string>, extra?: Record<string, string>) {
      // As the middleware reads it, from the Host header.
      const named = extractTenantSlug(host)
      at.slug = named ?? ''
      const headers = new Headers({ ...extra, host, cookie: [...jar].map((c) => c.join('=')).join('; ') })
      if (named) headers.set('x-steward-org-slug', named)
      if (body) headers.set('content-type', 'application/x-www-form-urlencoded')
      const request = new NextRequest(`https://${host}${path}`, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body && new URLSearchParams(body).toString(),
      })
      const response = await (body ? POST : GET)(request)
      for (const cookie of response.headers.getSetCookie()) {
        const [name, value] = cookie.split(';')[0].split('=')
        jar.set(name, value)
      }
      return response
    },
  }
}

/** Presses a provider's button and returns where the browser is sent. */
async function start(from: ReturnType<typeof browser>, provider: string, query = '') {
  const { csrfToken } = await (await from.send('/api/auth/csrf')).json()
  const res = await from.send(`/api/auth/signin/${provider}${query}`, {
    csrfToken,
    callbackUrl: '/dashboard',
  })
  const to = new URL(res.headers.get('location')!)
  stub.nonce = to.searchParams.get('nonce') ?? undefined
  return to
}

const hasSession = (jar: Map<string, string>) =>
  [...jar].some(([name, value]) => name.endsWith('session-token') && value)

describe.skipIf(!process.env.TEST_DATABASE_URL)('provider sign-in on a church address', () => {
  beforeAll(async () => {
    await db.org.createMany({
      data: [slugA, slugB].map((slug, i) => ({ id: orgIds[i], slug, name: slug })),
    })
    await db.user.create({
      data: { email, memberships: { create: { orgId: orgIds[0], role: 'ADMIN' } } },
    })
  })
  afterAll(async () => {
    await db.user.deleteMany({ where: { email } })
    await db.org.deleteMany({ where: { id: { in: orgIds } } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each(PROVIDERS)('%s returns to the main address and names the church', async (provider) => {
    await stubProviders()
    const church = browser(slugA)
    const to = await start(church, provider, '?state=someone-else')
    expect(to.searchParams.get('redirect_uri')).toBe(`${MAIN}/api/auth/callback/${provider}`)
    expect(to.searchParams.get('state')).toBe(slugA)
    expect(to.searchParams.get('code_challenge')).toBeTruthy()
    expect(to.searchParams.get('nonce')).toBeTruthy()
    for (const check of ['pkce', 'nonce']) {
      expect([...church.jar.keys()].some((name) => name.includes(check))).toBe(true)
    }
  })

  it('hands the person back to their church, which signs them in there', async () => {
    const tokenRequests = await stubProviders()
    const church = browser(slugA)
    const to = await start(church, 'auth0')
    const query = `?code=c1&state=${to.searchParams.get('state')}`

    const main = browser(null)
    const hop = await main.send(`/api/auth/callback/auth0${query}`)
    expect(hop.status).toBe(302)
    expect(hop.headers.get('location')).toBe(`https://${hostOf(slugA)}/api/auth/callback/auth0${query}`)
    expect(main.jar.size).toBe(0)

    const done = await church.send(`/api/auth/callback/auth0${query}`)
    expect(done.headers.get('location')).toBe(`https://${hostOf(slugA)}/dashboard`)
    expect(hasSession(church.jar)).toBe(true)
    expect(tokenRequests[0].get('redirect_uri')).toBe(`${MAIN}/api/auth/callback/auth0`)
    expect(tokenRequests[0].get('code_verifier')).toBeTruthy()
  })

  // What a provider sends when the person cancels, or it fails: no code, but the state.
  it.each(['access_denied', 'server_error'])(
    'takes %s back to the church and reports it there',
    async (error) => {
      await stubProviders()
      const church = browser(slugA)
      await start(church, 'auth0')
      const query = `?error=${error}&state=${slugA}`
      const hop = await browser(null).send(`/api/auth/callback/auth0${query}`)
      expect(hop.headers.get('location')).toBe(`https://${hostOf(slugA)}/api/auth/callback/auth0${query}`)
      const done = await church.send(`/api/auth/callback/auth0${query}`)
      expect(done.headers.get('location')).toMatch(new RegExp(`^https://${hostOf(slugA)}/auth/`))
      expect(hasSession(church.jar)).toBe(false)
    },
  )

  it('takes a sign-in that took too long back to the church and reports it there', async () => {
    await stubProviders()
    // The cookies the sign-in began with have expired.
    const hop = await browser(null).send(`/api/auth/callback/auth0?code=c1&state=${slugA}`)
    expect(hop.status).toBe(302)
    const done = await browser(slugA).send(`/api/auth/callback/auth0?code=c1&state=${slugA}`)
    expect(done.headers.get('location')).toMatch(new RegExp(`^https://${hostOf(slugA)}/auth/error`))
  })

  it.each([
    [new URL(MAIN).host, hostOf(slugA), null],
    [hostOf(slugA), new URL(MAIN).host, slugA],
  ])('reads the church from Host alone (%s, forwarded as %s)', (host, forwarded, church) => {
    const request = new NextRequest(`${MAIN}/api/auth/callback/auth0`, {
      headers: { host, 'x-forwarded-host': forwarded, 'x-steward-org-slug': slugB },
    })
    expect(middleware(request).headers.get('x-middleware-request-x-steward-org-slug')).toBe(church)
  })

  it('does not sign in at another church, and reports the failure there', async () => {
    await stubProviders()
    await start(browser(slugA), 'auth0')
    const other = browser(slugB)
    const res = await other.send(`/api/auth/callback/auth0?code=c1&state=${slugA}`)
    expect(hasSession(other.jar)).toBe(false)
    expect(res.headers.get('location')).toBe(`https://${hostOf(slugB)}/auth/error?error=Configuration`)
  })

  // A provider that ignores PKCE still writes into the token the nonce it was asked
  // with, so a code from another person's sign-in does not finish this one.
  it.each(['somebody-elses', undefined])(
    'does not finish a sign-in with a token for another one (nonce %j)',
    async (nonce) => {
      await stubProviders()
      const church = browser(slugA)
      await start(church, 'auth0')
      stub.nonce = nonce
      await church.send(`/api/auth/callback/auth0?code=c1&state=${slugA}`)
      expect(hasSession(church.jar)).toBe(false)
    },
  )

  it('sends an error from a button, answered as JSON, to the church address', async () => {
    vi.stubGlobal('fetch', async () => new Response('down', { status: 500 }))
    const church = browser(slugA)
    const { csrfToken } = await (await church.send('/api/auth/csrf')).json()
    const res = await church.send(
      '/api/auth/signin/auth0',
      { csrfToken, callbackUrl: '/dashboard' },
      { 'x-auth-return-redirect': '1' },
    )
    expect(new URL((await res.json()).url).host).toBe(hostOf(slugA))
  })

  it.each(['nobody-here', 'evil.example', `${slugA}.evil.example/`, ''])(
    'does not send anybody on for a church it does not have (%j)',
    async (state) => {
      await stubProviders()
      const res = await browser(null).send(
        `/api/auth/callback/auth0?code=c1&state=${encodeURIComponent(state)}`,
      )
      expect(new URL(res.headers.get('location')!).host).toBe(new URL(MAIN).host)
    },
  )

  it('does not send anybody on to a church whose name is no hostname label', async () => {
    const slug = `${run}.evil`
    const id = crypto.randomUUID()
    await db.org.create({ data: { id, slug, name: slug } })
    try {
      const res = await browser(null).send(`/api/auth/callback/auth0?code=c1&state=${slug}`)
      expect(new URL(res.headers.get('location')!).host).toBe(new URL(MAIN).host)
    } finally {
      await db.org.delete({ where: { id } })
    }
  })

  it('does not hand anybody on when self-hosted', async () => {
    vi.stubEnv('PLATFORM_ROOT_DOMAIN', '')
    try {
      const res = await browser(null).send(`/api/auth/callback/auth0?code=c1&state=${slugA}`)
      expect(new URL(res.headers.get('location')!).host).toBe(new URL(MAIN).host)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  describe('around whatever Auth.js answers', () => {
    afterEach(() => vi.unstubAllEnvs())
    const church = `https://${hostOf(slugA)}`

    /** A request to a church's host (or the main one), answered by `response`. */
    async function through(response: Response, path = '/api/auth/callback/email', slug = slugA) {
      const handle = vi.fn(async () => response)
      const request = new NextRequest(`${MAIN}${path}`, {
        headers: slug ? { 'x-steward-org-slug': slug } : {},
      })
      return { out: await churchSignIn(request, handle), handle }
    }
    const to = (location: string) => new Response(null, { status: 302, headers: { location } })

    it.each([MAIN, `${MAIN}/auth/error`])('moves %s to the church', async (location) => {
      const { out } = await through(to(location))
      expect(out.headers.get('location')).toBe(church + location.slice(MAIN.length))
      const json = await through(Response.json({ url: location }))
      expect((await json.out.json()).url).toBe(church + location.slice(MAIN.length))
    })

    it.each([`${MAIN}.evil/x`, `${MAIN}.evil`, 'https://id.example.test/authorize'])(
      'leaves %s alone',
      async (url) => {
        expect((await through(to(url))).out.headers.get('location')).toBe(url)
        expect((await (await through(Response.json({ url }))).out.json()).url).toBe(url)
      },
    )

    it('keeps every cookie it was answered with', async () => {
      for (const answer of [to(`${MAIN}/x`), Response.json({ url: `${MAIN}/x` })]) {
        answer.headers.append('set-cookie', 'a=1; Path=/')
        answer.headers.append('set-cookie', 'b=2; Path=/')
        const { out } = await through(answer)
        expect(out.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/'])
      }
    })

    it('does not let the hand-on be cached', async () => {
      const { out, handle } = await through(to(MAIN), `/api/auth/callback/auth0?state=${slugA}`, '')
      expect(out.headers.get('cache-control')).toBe('no-store')
      expect(handle).not.toHaveBeenCalled()
    })

    it('does not hand on for a provider it does not know', async () => {
      const { handle } = await through(to(MAIN), `/api/auth/callback/other?state=${slugA}`, '')
      expect(handle).toHaveBeenCalled()
    })

    it('takes AUTH_URL over NEXTAUTH_URL, as Auth.js does', async () => {
      vi.stubEnv('AUTH_URL', 'https://other.example.test')
      const { out } = await through(to('https://other.example.test/x'))
      expect(out.headers.get('location')).toBe(`${church}/x`)
    })

    it('does nothing when AUTH_URL is set and empty, which hides NEXTAUTH_URL from Auth.js', async () => {
      vi.stubEnv('AUTH_URL', '')
      expect((await through(to(MAIN))).out.headers.get('location')).toBe(MAIN)
    })
  })

  it('signs out to the church address', async () => {
    const church = browser(slugA)
    const { csrfToken } = await (await church.send('/api/auth/csrf')).json()
    const res = await church.send('/api/auth/signout', { csrfToken, callbackUrl: '/' })
    expect(res.headers.get('location')).toBe(`https://${hostOf(slugA)}/`)
  })

  it('changes nothing on a self-hosted install', async () => {
    await stubProviders()
    vi.stubEnv('PLATFORM_ROOT_DOMAIN', '')
    try {
      const to = await start(browser(null), 'auth0')
      expect(to.host).toBe('id.example.test')
      expect(to.searchParams.get('state')).toBeNull()
      expect(to.searchParams.get('nonce')).toBeTruthy()
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
