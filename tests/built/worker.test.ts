// The Worker as it would be deployed: the files `pnpm build` wrote, run in the Workers runtime
// (docs/adr/0001, decisions 5 and 7). `pnpm test:built` runs this after a build.
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type JWTPayload, SignJWT, exportJWK, generateKeyPair } from 'jose'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { type TestHarness, createTestHarness } from 'wrangler'

const DIST = resolve(import.meta.dirname, '..', '..', 'dist')
const WORKER = join(DIST, 'shadowpaths')
const TEAM = 'team.example.com'
const SECRETS = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: 'sample-audience', OWNER_EMAIL: 'owner@example.com' }

/** One path of each kind: an asset, the page, the API, and nothing at all. */
const asset = `/assets/${readdirSync(join(DIST, 'client', 'assets'))[0]}`
const PATHS = [asset, '/', '/index.html', '/api/v1/health', '/api/v1/settings', '/no/such/path']

describe('the built Worker', () => {
  let server: TestHarness
  const start = async (secrets: Record<string, string>) => {
    server = createTestHarness({ root: WORKER, workers: [{ configPath: 'wrangler.json', secrets }] })
    await server.listen()
  }

  it('holds no development identity', () => {
    const code = readdirSync(WORKER, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.js'))
      .map((file) => readFileSync(join(WORKER, file), 'utf8'))
      .join('\n')
    // The code is the real one: the header the check reads is in it.
    expect(code).toContain('Cf-Access-Jwt-Assertion')
    for (const trace of ['sp-dev-identity', '__DEV_IDENTITY__', 'x-signed-in-as']) expect(code).not.toContain(trace)
  })

  describe('with no secrets placed', () => {
    beforeAll(() => start({}), 60_000)
    afterAll(() => server.close())

    it('refuses everything with an empty 403', async () => {
      for (const path of PATHS) {
        const response = await server.fetch(path)
        expect(response.status, path).toBe(403)
        expect(await response.text(), path).toBe('')
      }
    })
  })

  describe('with the three secrets placed', () => {
    let sign: (claims?: JWTPayload) => Promise<string>

    beforeAll(async () => {
      const { publicKey, privateKey } = await generateKeyPair('RS256')
      const certs = { keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] }
      // The Worker asks the team's address for its keys. Nothing here leaves this machine.
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = new URL(input instanceof Request ? input.url : String(input))
        if (url.href !== `https://${TEAM}/cdn-cgi/access/certs`) throw new Error('the Worker called an address it should not')
        return Response.json(certs)
      })
      const now = Math.floor(Date.now() / 1000)
      sign = (claims = {}) =>
        new SignJWT({ aud: [SECRETS.ACCESS_AUD], iss: `https://${TEAM}`, nbf: now - 5, exp: now + 600, email: SECRETS.OWNER_EMAIL, ...claims }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).sign(privateKey)
      await start(SECRETS)
    }, 60_000)
    afterAll(async () => {
      await server.close()
      vi.restoreAllMocks()
    })

    it('still refuses a request with no token, and one for somebody else', async () => {
      const other = await sign({ email: 'someone@example.com' })
      for (const path of PATHS) {
        for (const headers of [{}, { 'Cf-Access-Jwt-Assertion': other }] as Record<string, string>[]) {
          const response = await server.fetch(path, { headers })
          expect(response.status, path).toBe(403)
          expect(await response.text(), path).toBe('')
        }
      }
    })

    it('gives the owner the app, its files and its API', async () => {
      const headers = { 'Cf-Access-Jwt-Assertion': await sign() }
      expect(await (await server.fetch('/api/v1/health', { headers })).json()).toEqual({ ok: true })
      expect((await server.fetch(asset, { headers })).status).toBe(200)
      expect(await (await server.fetch('/walks', { headers })).text()).toContain('<div id="root">')
    })
  })
})
