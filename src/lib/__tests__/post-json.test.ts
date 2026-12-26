import { afterEach, describe, expect, it, vi } from 'vitest'
import { postJson } from '@/lib/post-json'

const answering = (response: Response | Error) => {
  const fetch = vi.fn(async () => {
    if (response instanceof Error) throw response
    return response
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => vi.unstubAllGlobals())

describe('postJson', () => {
  it('sends the body as JSON and gives back the answer', async () => {
    const fetch = answering(Response.json({ success: true }))
    expect(await postJson('/api/x', { a: 1 })).toEqual({ data: { success: true } })
    expect(fetch).toHaveBeenCalledWith('/api/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"a":1}',
    })
  })

  it.each([
    ['the reason given', { error: 'No longer valid' }, 'No longer valid'],
    [
      'every detail, rather than "Invalid input"',
      { error: 'Invalid input', details: [{ message: 'Too short.' }, { message: 'Needs a number.' }] },
      'Too short. Needs a number.',
    ],
    ['the reason, when there are no details', { error: 'Invalid input', details: [] }, 'Invalid input'],
    ['something, when no reason is given', {}, 'Something went wrong. Try again.'],
  ])('shows %s', async (_name, body, sentence) => {
    answering(Response.json(body, { status: 400 }))
    expect(await postJson('/api/x', {})).toEqual({ error: sentence })
  })

  it.each([
    ['a failure', 502],
    ['a success', 200],
  ])('does not break on %s that is not JSON', async (_name, status) => {
    answering(new Response('<html>Bad gateway</html>', { status }))
    expect(await postJson('/api/x', {})).toEqual({ error: 'Something went wrong. Try again.' })
  })

  it('says so when the server cannot be reached', async () => {
    answering(new TypeError('Failed to fetch'))
    expect(await postJson('/api/x', {})).toEqual({ error: 'We could not reach the server. Try again.' })
  })
})
