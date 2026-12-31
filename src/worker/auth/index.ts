// The owner check: the first step of the chain, before any file and any route (docs/adr/0001,
// decisions 5 to 7). FROZEN after wave 1.
//
// There is no list of paths it lets through and no way round it by a header, a query or a cookie.
import type { MiddlewareHandler } from 'hono'
import type { AppEnv } from '../env.ts'
import { errorResponse } from '../lib/errors.ts'
import { logLine } from '../lib/log.ts'
import { type Refusal, type TeamKeys, accessConfig, checkToken, publishedKeys } from './access.ts'

/**
 * True in `pnpm dev`, false in every build and every test. The bundler writes the value in place of
 * the name, so what stands behind a false one is not in the built Worker at all: tests/built/ looks
 * for the marker below and must not find it.
 */
declare const __DEV_IDENTITY__: boolean

const TOKEN_HEADER = 'Cf-Access-Jwt-Assertion'

/** A refusal says nothing: no reason, no hint of what is here. */
const refuse = () => new Response(null, { status: 403, headers: { 'cache-control': 'no-store' } })

/** Lets the owner through and answers everyone else with an empty 403. A test hands in its own keys. */
export function ownerOnly(keysOf: (team: string) => TeamKeys = publishedKeys): MiddlewareHandler<AppEnv> {
  // One team, so one set of keys, kept for as long as this copy of the Worker lives.
  let kept: { team: string; keys: TeamKeys } | undefined

  return async (c, next) => {
    if (__DEV_IDENTITY__) {
      // On the owner's machine there is no Access in front, and the server listens to that machine alone.
      c.header('x-signed-in-as', 'sp-dev-identity-marker')
      return next()
    }

    const config = accessConfig(c.env)
    let refusal: Refusal | null = 'not_configured'
    if (config) {
      if (kept?.team !== config.team) kept = { team: config.team, keys: keysOf(config.team) }
      refusal = await checkToken(c.req.header(TOKEN_HEADER), config, kept.keys)
    }
    if (refusal === null) return next()
    logLine('refused', { reason: refusal })
    return refuse()
  }
}

/**
 * Refuses a write that another site's page sent. The sign-in is a cookie, which the browser adds to
 * such a request too, so the owner's token alone does not show that the owner meant it. Every
 * browser says where a request came from in `Sec-Fetch-Site`, and a page can't change it. What is
 * not a browser does not send it.
 */
export function ownPagesOnly(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const from = c.req.header('Sec-Fetch-Site')
    const reads = c.req.method === 'GET' || c.req.method === 'HEAD'
    if (reads || from === undefined || from === 'same-origin') return next()
    logLine('refused', { reason: 'other_site' })
    return errorResponse('refused', 'That request came from another site.')
  }
}
