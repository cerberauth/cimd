import { describe, it, expect } from 'vitest'
import app from '../src/index'
import { generateEdDsaTestKeyPair, mockJwks, signEdDsaTestJwt } from './testAuth'
import { makeTestEnv } from './testKv'

describe('/api/* JWT gate', () => {
  it.each([
    ['GET', '/api/clients/abc'],
    ['PUT', '/api/clients/abc'],
    ['DELETE', '/api/clients/abc'],
  ])('rejects %s %s without a bearer token', async (method, path) => {
    const env = makeTestEnv()
    const res = await app.request(path, { method }, env)
    expect(res.status).toBe(401)
  })
})

describe('/api/* JWT gate with the new issuer', () => {
  const JWKS = 'https://auth.cerberauth.com/api/auth/jwks'
  const ISSUER = 'https://auth.cerberauth.com/api/auth'
  const AUDIENCE = 'https://cimd.cerberauth.com'
  const env = () => makeTestEnv({ CIMD_API_JWKS_URI: JWKS, CIMD_API_ISSUER: ISSUER, CIMD_API_AUDIENCE: AUDIENCE })
  const now = () => Math.floor(Date.now() / 1000)
  const claims = (overrides: Record<string, unknown> = {}) => ({
    iss: ISSUER,
    aud: AUDIENCE,
    sub: 'client-1',
    iat: now(),
    exp: now() + 600,
    ...overrides,
  })

  const call = async (token: string) =>
    app.request('/api/clients/abc', { headers: { Authorization: `Bearer ${token}` } }, env())

  it('accepts an EdDSA access token signed by the issuer', async () => {
    const keys = await generateEdDsaTestKeyPair()
    const restore = mockJwks(JWKS, keys)
    try {
      expect((await call(await signEdDsaTestJwt(claims(), keys))).status).not.toBe(401)
    } finally {
      restore()
    }
  })

  it('still accepts the plain JWT type of the previous issuer', async () => {
    const keys = await generateEdDsaTestKeyPair()
    const restore = mockJwks(JWKS, keys)
    try {
      expect((await call(await signEdDsaTestJwt(claims(), keys, 'JWT'))).status).not.toBe(401)
    } finally {
      restore()
    }
  })

  it('rejects an ID token type, which is not an access token', async () => {
    const keys = await generateEdDsaTestKeyPair()
    const restore = mockJwks(JWKS, keys)
    try {
      expect((await call(await signEdDsaTestJwt(claims(), keys, 'id_token+jwt'))).status).toBe(401)
    } finally {
      restore()
    }
  })

  it.each([
    ['another issuer', { iss: 'https://oauth.cerberauth.com' }],
    ['another audience', { aud: 'https://other.example.com' }],
    ['an expired token', { exp: now() - 60 }],
  ])('rejects %s', async (_name, overrides) => {
    const keys = await generateEdDsaTestKeyPair()
    const restore = mockJwks(JWKS, keys)
    try {
      expect((await call(await signEdDsaTestJwt(claims(overrides), keys))).status).toBe(401)
    } finally {
      restore()
    }
  })

  it('rejects a token signed by a key the issuer does not publish', async () => {
    const published = await generateEdDsaTestKeyPair('k1')
    const other = await generateEdDsaTestKeyPair('k1')
    const restore = mockJwks(JWKS, published)
    try {
      expect((await call(await signEdDsaTestJwt(claims(), other))).status).toBe(401)
    } finally {
      restore()
    }
  })
})
