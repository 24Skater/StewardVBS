import { describe, it, expect, vi, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { churchUrl, linkBase } from '../platform-domain'
import { middleware } from '@/middleware'

afterEach(() => vi.unstubAllEnvs())

function settings(env: Record<string, string>) {
  for (const name of ['PLATFORM_ROOT_DOMAIN', 'AUTH_URL', 'NEXTAUTH_URL', 'VERCEL_PROJECT_PRODUCTION_URL']) {
    vi.stubEnv(name, env[name] ?? '')
  }
}

describe('the address put in links', () => {
  it.each([
    [{ PLATFORM_ROOT_DOMAIN: 'example.test', NEXTAUTH_URL: 'https://app.example.test' }, 'https://grace-stewardvbs.app.example.test'],
    [{ NEXTAUTH_URL: 'https://vbs.church.org/' }, 'https://vbs.church.org'],
    [{ AUTH_URL: 'https://auth.church.org', NEXTAUTH_URL: 'https://vbs.church.org' }, 'https://auth.church.org'],
    [{ VERCEL_PROJECT_PRODUCTION_URL: 'vbs.church.org' }, 'https://vbs.church.org'],
    [{}, null],
  ])('comes from settings: %o', (env, address) => {
    settings(env)
    expect(churchUrl('grace')).toBe(address)
  })

  it('is this machine only outside production', () => {
    settings({})
    expect(linkBase('grace')).toBe('http://localhost:3000')
    vi.stubEnv('NODE_ENV', 'production')
    expect(linkBase('grace')).toBeNull()
  })
})

describe('the sign-in redirect', () => {
  it('carries a path back, not the address the server happens to listen on', () => {
    const response = middleware(new NextRequest('http://0.0.0.0:3000/dashboard/x?y=1&z=%2F%2Fevil.test'))
    const target = new URL(response.headers.get('location')!)
    expect(target.searchParams.get('callbackUrl')).toBe('/dashboard/x?y=1&z=%2F%2Fevil.test')
  })
})

describe('a session too large for one cookie', () => {
  it.each(['authjs.session-token.0', '__Secure-authjs.session-token.1'])('is a session: %s', (name) => {
    const request = new NextRequest('http://localhost/dashboard', { headers: { cookie: `${name}=a` } })
    expect(middleware(request).headers.get('location')).toBeNull()
  })
})

