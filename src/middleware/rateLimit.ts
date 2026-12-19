import type { Context, MiddlewareHandler } from 'hono'
import type { Env } from '../types'
import { jsonError } from '../lib/responses'

export type RateLimiterBinding = 'API_RATE_LIMITER' | 'VALIDATE_RATE_LIMITER' | 'SERVE_RATE_LIMITER'

// Must match `simple.period` in wrangler.json (the binding only allows 10 or 60).
const RETRY_AFTER_SECONDS = 60

/**
 * Per-client rate limiting backed by the Workers Rate Limiting binding.
 *
 * Counters are per Cloudflare location, so this is a coarse abuse guard, not
 * an exact quota. Fails open: a missing binding (local dev, tests) or a
 * limiter error never takes the service down.
 */
export function rateLimit(binding: RateLimiterBinding): MiddlewareHandler<{ Bindings: Env }> {
  return async (c: Context<{ Bindings: Env }>, next) => {
    const limiter = c.env[binding]
    if (!limiter) return next()

    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown'
    let success: boolean
    try {
      success = (await limiter.limit({ key: `${binding}:${ip}` })).success
    } catch (err) {
      console.error({
        event: 'rate_limiter_error',
        binding,
        error: err instanceof Error ? err.message : 'unknown',
      })
      return next()
    }

    if (!success) {
      console.warn({
        event: 'rate_limited',
        binding,
        method: c.req.method,
        path: c.req.path,
      })
      const res = jsonError(429, 'too many requests')
      res.headers.set('Retry-After', String(RETRY_AFTER_SECONDS))
      return res
    }

    return next()
  }
}
