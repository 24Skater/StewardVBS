import { describe, it, expect, vi, beforeEach } from 'vitest'

const { needsSetup, transaction, findUnique } = vi.hoisted(() => ({
  needsSetup: vi.fn(),
  transaction: vi.fn(),
  findUnique: vi.fn(),
}))

vi.mock('@/lib/setup', () => ({ needsSetup }))
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique } } }))
vi.mock('@/lib/prisma-unscoped', () => ({ unscopedPrisma: { $transaction: transaction, membership: { count: async () => 0 } } }))

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/setup/route'

const setUp = () =>
  POST(
    new NextRequest('http://localhost/api/setup', {
      method: 'POST',
      body: JSON.stringify({ name: 'Ada', email: 'ada@example.org', password: 'Admin1pass' }),
    }),
  )

beforeEach(() => {
  needsSetup.mockReset().mockResolvedValue(true)
  findUnique.mockReset().mockResolvedValue(null)
  transaction.mockReset().mockResolvedValue({
    user: { id: 'u1', email: 'ada@example.org', name: 'Ada' },
    org: { id: 'o1', name: 'Our Church' },
  })
})

describe('the first administrator', () => {
  it('can be made again after a setup that was interrupted', async () => {
    // One transaction, so a failure leaves no account or church behind.
    transaction.mockRejectedValueOnce(new Error('connection lost'))
    expect((await setUp()).status).toBe(500)
    expect((await setUp()).status).toBe(200)
  })

  it('cannot be made once there is one', async () => {
    needsSetup.mockResolvedValue(false)
    expect((await setUp()).status).toBe(403)
    expect(transaction).not.toHaveBeenCalled()
  })
})
