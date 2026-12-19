import { describe, it, expect } from 'vitest'
import app from '../src/index'
import { makeTestEnv } from './testKv'

function limiter(success: boolean | 'throw') {
  const keys: string[] = []
  return {
    keys,
    binding: {
      async limit({ key }: { key: string }) {
        keys.push(key)
        if (success === 'throw') throw new Error('boom')
        return { success }
      },
    } as unknown as RateLimit,
  }
}

describe('rate limiting', () => {
  it('returns 429 with Retry-After when the limiter rejects', async () => {
    const l = limiter(false)
    const env = makeTestEnv({ SERVE_RATE_LIMITER: l.binding })
    const res = await app.request('/c/abc', { headers: { 'CF-Connecting-IP': '203.0.113.7' } }, env)
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(l.keys).toEqual(['SERVE_RATE_LIMITER:203.0.113.7'])
  })

  it('rejects /api/* before authentication when limited', async () => {
    const env = makeTestEnv({ API_RATE_LIMITER: limiter(false).binding })
    const res = await app.request('/api/clients/abc', {}, env)
    expect(res.status).toBe(429)
  })

  it('passes requests through when under the limit', async () => {
    const env = makeTestEnv({ SERVE_RATE_LIMITER: limiter(true).binding })
    const res = await app.request('/c/missing', {}, env)
    expect(res.status).toBe(404)
  })

  it('fails open when the limiter errors or is not bound', async () => {
    const throwing = makeTestEnv({ SERVE_RATE_LIMITER: limiter('throw').binding })
    expect((await app.request('/c/missing', {}, throwing)).status).toBe(404)
    expect((await app.request('/c/missing', {}, makeTestEnv())).status).toBe(404)
  })
})
