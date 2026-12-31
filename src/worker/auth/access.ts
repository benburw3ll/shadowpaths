// The Access token, checked by the Worker itself (docs/adr/0001, decision 5). Cloudflare Access sits
// in front; this is the second lock, so a route set up wrong out there is still closed here.
// FROZEN after wave 1.
import { type FetchImplementation, type JWTPayload, type JWTVerifyGetKey, createRemoteJWKSet, customFetch, errors, jwtVerify } from 'jose'
import type { Env } from '../env.ts'

/** Why a request was refused. It goes to the log and nowhere else. */
export type Refusal =
  | 'not_configured'
  | 'no_token'
  | 'bad_token'
  | 'bad_signature'
  | 'unknown_key'
  | 'keys_unavailable'
  | 'wrong_audience'
  | 'wrong_issuer'
  | 'expired'
  | 'not_yet_valid'
  | 'wrong_owner'

/** What a token is checked against, from three Worker secrets. */
export interface AccessConfig {
  /** The Access team's host name. */
  team: string
  /** The Access application's audience tag. */
  audience: string
  /** The owner's sign-in address, in lower case. */
  owner: string
}

/** The three values, or null when any is missing or can't be one: then nobody gets in. */
export function accessConfig(env: Pick<Env, 'ACCESS_TEAM_DOMAIN' | 'ACCESS_AUD' | 'OWNER_EMAIL'>): AccessConfig | null {
  const team = (env.ACCESS_TEAM_DOMAIN ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https:\/\//, '')
    .replace(/\/$/, '')
  const audience = (env.ACCESS_AUD ?? '').trim()
  const owner = (env.OWNER_EMAIL ?? '').trim().toLowerCase()
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(team) || audience === '' || !owner.includes('@')) return null
  return { team, audience, owner }
}

/** Finds the key that signed a token. */
export type TeamKeys = JWTVerifyGetKey

/**
 * The team's published keys, fetched when first needed and kept in memory. A token signed with a
 * key that is not among them fetches them once more, and not again for half a minute, so no run of
 * bad tokens can make a loop of fetches.
 */
export function publishedKeys(team: string, fetcher?: FetchImplementation): TeamKeys {
  return createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`), { cooldownDuration: 30_000, ...(fetcher ? { [customFetch]: fetcher } : {}) })
}

/** Checks one token. Null means it is the owner's; anything else is why it is not. */
export async function checkToken(token: string | null | undefined, config: AccessConfig, keys: TeamKeys): Promise<Refusal | null> {
  if (!token) return 'no_token'
  let claims: JWTPayload
  try {
    const verified = await jwtVerify(token, keys, {
      algorithms: ['RS256'],
      audience: config.audience,
      issuer: `https://${config.team}`,
      requiredClaims: ['exp', 'nbf'],
    })
    claims = verified.payload
  } catch (error) {
    return refusalOf(error)
  }
  return typeof claims.email === 'string' && claims.email.trim().toLowerCase() === config.owner ? null : 'wrong_owner'
}

function refusalOf(error: unknown): Refusal {
  if (error instanceof errors.JWTExpired) return 'expired'
  if (error instanceof errors.JWTClaimValidationFailed) {
    if (error.claim === 'aud') return 'wrong_audience'
    if (error.claim === 'iss') return 'wrong_issuer'
    if (error.claim === 'nbf' && error.reason === 'check_failed') return 'not_yet_valid'
    return 'bad_token'
  }
  if (error instanceof errors.JWSSignatureVerificationFailed) return 'bad_signature'
  if (error instanceof errors.JWKSNoMatchingKey) return 'unknown_key'
  if (error instanceof errors.JWTInvalid || error instanceof errors.JWSInvalid || error instanceof errors.JOSEAlgNotAllowed || error instanceof errors.JOSENotSupported) return 'bad_token'
  // The team's keys could not be read. The door stays shut.
  return 'keys_unavailable'
}
