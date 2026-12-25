/**
 * A provider sign-in on a hosted church's own address, through the real route and
 * the real Auth.js handlers. The identity providers are stubs. Skipped without
 * TEST_DATABASE_URL; CI sets it.
 */
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'

const { at } = vi.hoisted(() => {
  Object.assign(process.env, {
    PLATFORM_ROOT_DOMAIN: 'example.test',
    NEXTAUTH_SECRET: 'church-callback-test-secret',
    NEXTAUTH_URL: 'https://main.example.test',
    AUTH0_ISSUER: 'https://id.example.test',
    AUTH0_CLIENT_ID: 'vbs',
    AUTH0_CLIENT_SECRET: 'stub',
    GOOGLE_CLIENT_ID: 'g',
    GOOGLE_CLIENT_SECRET: 'stub',
    AZURE_AD_CLIENT_ID: 'm',
    AZURE_AD_CLIENT_SECRET: 'stub',
    AZURE_AD_TENANT_ID: 'tenant',
  })
  return { at: { slug: '' } }
})

vi.mock('next/headers', () => ({
  headers: async () => new Headers(at.slug ? { 'x-steward-org-slug': at.slug } : {}),
}))

import { SignJWT, generateKeyPair } from 'jose'
import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/auth/[...nextauth]/route'
import { unscopedPrisma as db } from '@/lib/prisma-unscoped'

const MAIN = 'https://main.example.test'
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
    new SignJWT({ email, email_verified: true })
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
  const host = slug ? hostOf(slug) : 'main.example.test'
  const jar = new Map<string, string>()
  return {
    jar,
    async send(path: string, body?: Record<string, string>) {
      at.slug = slug ?? ''
      const headers = new Headers({ host, cookie: [...jar].map((c) => c.join('=')).join('; ') })
      if (slug) headers.set('x-steward-org-slug', slug)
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
  return new URL(res.headers.get('location')!)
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
    expect([...church.jar.keys()].some((name) => name.includes('pkce'))).toBe(true)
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

  it('does not sign in at another church, and reports the failure there', async () => {
    await stubProviders()
    await start(browser(slugA), 'auth0')
    const other = browser(slugB)
    const res = await other.send(`/api/auth/callback/auth0?code=c1&state=${slugA}`)
    expect(hasSession(other.jar)).toBe(false)
    expect(res.headers.get('location')).toBe(`https://${hostOf(slugB)}/auth/error?error=Configuration`)
  })

  it.each(['nobody-here', 'evil.example', `${slugA}.evil.example/`, ''])(
    'does not send anybody on for a church it does not have (%j)',
    async (state) => {
      await stubProviders()
      const res = await browser(null).send(
        `/api/auth/callback/auth0?code=c1&state=${encodeURIComponent(state)}`,
      )
      expect(new URL(res.headers.get('location')!).host).toBe('main.example.test')
    },
  )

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
      expect(to.searchParams.get('state')).toBeNull()
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
