import { vi } from 'vitest'
import { Jwt } from 'hono/utils/jwt'

export interface TestKeyPair {
  privateJwk: JsonWebKey & { kid: string; alg: string }
  publicJwk: JsonWebKey & { kid: string; alg: string }
}

export async function generateTestKeyPair(kid = 'test-key'): Promise<TestKeyPair> {
  const { privateKey, publicKey } = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair
  const privateJwk = (await crypto.subtle.exportKey('jwk', privateKey)) as JsonWebKey
  const publicJwk = (await crypto.subtle.exportKey('jwk', publicKey)) as JsonWebKey
  return {
    privateJwk: { ...privateJwk, alg: 'RS256', kid },
    publicJwk: { ...publicJwk, alg: 'RS256', kid },
  }
}

export async function generateEdDsaTestKeyPair(kid = 'test-ed-key'): Promise<TestKeyPair> {
  const { privateKey, publicKey } = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
  const privateJwk = (await crypto.subtle.exportKey('jwk', privateKey)) as JsonWebKey
  const publicJwk = (await crypto.subtle.exportKey('jwk', publicKey)) as JsonWebKey
  return {
    privateJwk: { ...privateJwk, alg: 'EdDSA', kid },
    publicJwk: { ...publicJwk, alg: 'EdDSA', kid },
  }
}

const base64Url = (bytes: Uint8Array | string): string =>
  btoa(typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

/** An RFC 9068 access token: EdDSA, `typ: at+jwt`. */
export async function signEdDsaTestJwt(
  payload: Record<string, unknown>,
  keyPair: TestKeyPair,
  typ = 'at+jwt',
): Promise<string> {
  const signingInput = `${base64Url(JSON.stringify({ alg: 'EdDSA', typ, kid: keyPair.privateJwk.kid }))}.${base64Url(JSON.stringify(payload))}`
  const key = await crypto.subtle.importKey('jwk', keyPair.privateJwk, { name: 'Ed25519' }, false, ['sign'])
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'Ed25519' }, key, new TextEncoder().encode(signingInput)),
  )
  return `${signingInput}.${base64Url(signature)}`
}

export function signTestJwt(payload: Record<string, unknown>, keyPair: TestKeyPair): Promise<string> {
  return Jwt.sign(payload, keyPair.privateJwk, 'RS256')
}

/** Stubs global fetch so jwks_uri resolves to the given test public key. Returns a restore function. */
export function mockJwks(jwksUri: string, keyPair: TestKeyPair): () => void {
  const original = globalThis.fetch
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (url === jwksUri) {
      return new Response(JSON.stringify({ keys: [keyPair.publicJwk] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return original(input, init)
  }) as typeof fetch
  return () => {
    globalThis.fetch = original
  }
}
