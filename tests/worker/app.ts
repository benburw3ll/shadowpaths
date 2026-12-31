// The whole app for a worker test, with the owner signed in. Every request needs a token in a test,
// as in a build, and this makes one: the key pair is made here each time and lives nowhere else.
//
//   import { call } from '../../../../tests/worker/app.ts'
//   const response = await call('/api/v1/walks', { method: 'POST', json: { ... } })
import { type JWTPayload, SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose'
import { createApp } from '../../src/worker/app.ts'
import type { Env } from '../../src/worker/env.ts'
import { env } from './db.ts'

/** Stand-ins for the three Worker secrets the owner places. */
export const ACCESS = { ACCESS_TEAM_DOMAIN: 'team.example.com', ACCESS_AUD: 'sample-audience', OWNER_EMAIL: 'owner@example.com' } as const

export const signedInEnv: Env = { ...env, ...ACCESS }

const { publicKey, privateKey } = await generateKeyPair('RS256')
const published = { keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] }

/** What the team would publish: the public half of the key that signs these tokens. */
export const testKeys = createLocalJWKSet(published)

export const app = createApp({ keysOf: () => testKeys })

const seconds = () => Math.floor(Date.now() / 1000)

/** A token as Access would send it, for the owner, with any claim changed. */
export async function tokenWith(claims: JWTPayload = {}, options: { key?: CryptoKey; kid?: string } = {}): Promise<string> {
  const now = seconds()
  return new SignJWT({ aud: [ACCESS.ACCESS_AUD], iss: `https://${ACCESS.ACCESS_TEAM_DOMAIN}`, iat: now, nbf: now - 1, exp: now + 600, email: ACCESS.OWNER_EMAIL, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: options.kid ?? 'k1' })
    .sign(options.key ?? privateKey)
}

/** Sends one request as the owner. `json` is the body, sent as JSON. */
export async function call(path: string, init: RequestInit & { json?: unknown } = {}): Promise<Response> {
  const { json, ...rest } = init
  const headers = new Headers(rest.headers)
  headers.set('Cf-Access-Jwt-Assertion', await tokenWith())
  if (json !== undefined) headers.set('content-type', 'application/json')
  return app.fetch(new Request(`http://localhost${path}`, { ...rest, headers, ...(json === undefined ? {} : { body: JSON.stringify(json) }) }), signedInEnv)
}
