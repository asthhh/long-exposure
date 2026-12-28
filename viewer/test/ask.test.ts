import { afterEach, expect, it, vi } from 'vitest'
import { ask, reason } from '../src/ask'

afterEach(() => vi.unstubAllGlobals())

it('finds the reason in an answer', () => {
  expect(reason('{"detail":"This team is not in the data."}')).toBe('This team is not in the data.')
  expect(reason('{"detail":[{"msg":"Value error, a day looks like 2026-07-20"}]}')).toBe('a day looks like 2026-07-20')
  expect(reason('<html>')).toBe('')
})
it('says what to do when nobody answers', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  await expect(ask('api/shelf')).rejects.toThrow('Is the darkroom still running?')
})
it('passes the sentence of the server on', async () => {
  vi.stubGlobal('fetch', async () => new Response('{"detail":"Develop it again."}', { status: 404 }))
  await expect(ask('api/rolls/x')).rejects.toThrow('Develop it again.')
})
