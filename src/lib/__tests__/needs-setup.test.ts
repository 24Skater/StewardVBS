import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { count, warn } = vi.hoisted(() => ({ count: vi.fn(), warn: vi.fn() }))
vi.mock('../prisma', () => ({ prisma: {} }))
vi.mock('../prisma-unscoped', () => ({ unscopedPrisma: { membership: { count } } }))
vi.mock('../logger', () => ({ logger: { warn, info: vi.fn(), error: vi.fn() } }))

// Loaded afresh: it remembers having said why /setup is closed.
const load = async () => (await import('../setup')).needsSetup

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubEnv('PLATFORM_ROOT_DOMAIN', '')
  vi.stubEnv('PLATFORM_SERVICE_TOKEN', '')
  count.mockResolvedValue(0)
})
afterEach(() => vi.unstubAllEnvs())

describe('the first-run wizard', () => {
  it('is open on a self-hosted install with no administrator', async () => {
    expect(await (await load())()).toBe(true)
  })

  it.each(['PLATFORM_ROOT_DOMAIN', 'PLATFORM_SERVICE_TOKEN'])(
    'is closed with only %s set, and says so once',
    async (name) => {
      vi.stubEnv(name, 'value-not-to-be-logged')
      const needsSetup = await load()

      expect(await needsSetup()).toBe(false)
      expect(await needsSetup()).toBe(false)

      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn.mock.calls[0].join(' ')).toContain(name)
      expect(warn.mock.calls[0].join(' ')).not.toContain('value-not-to-be-logged')
    },
  )

  it('says nothing once there is an administrator', async () => {
    vi.stubEnv('PLATFORM_ROOT_DOMAIN', 'example.test')
    count.mockResolvedValue(1)
    expect(await (await load())()).toBe(false)
    expect(warn).not.toHaveBeenCalled()
  })
})
