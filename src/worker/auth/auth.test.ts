// Only the owner gets in, on every path (docs/adr/0001, decision 5).
import { generateKeyPair } from 'jose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACCESS, app, call, signedInEnv, testKeys, tokenWith } from '../../../tests/worker/app.ts'
import { accessConfig, checkToken, publishedKeys } from './access.ts'

const seconds = () => Math.floor(Date.now() / 1000)
const send = (path: string, token?: string, env = signedInEnv, method = 'GET') =>
  app.fetch(new Request(`http://localhost${path}`, { method, headers: token === undefined ? {} : { 'Cf-Access-Jwt-Assertion': token } }), env)

/** Runs a request and answers with it and with the log lines it wrote. */
async function watched(run: () => Response | Promise<Response>): Promise<{ response: Response; lines: string[] }> {
  const lines: string[] = []
  const log = vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line))
  const response = await run()
  log.mockRestore()
  return { response, lines }
}

async function expectRefused(run: () => Response | Promise<Response>, reason: string): Promise<void> {
  const { response, lines } = await watched(run)
  expect(response.status, reason).toBe(403)
  expect(await response.text(), reason).toBe('')
  expect(lines).toHaveLength(1)
  // The line holds the reason code and nothing else.
  expect(JSON.parse(lines[0]!)).toEqual({ event: 'refused', at: expect.any(String), reason })
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the owner check', () => {
  it('lets one valid token through, whatever the case of the address', async () => {
    expect((await call('/api/v1/health')).status).toBe(200)
    expect((await send('/api/v1/health', await tokenWith({ email: 'Owner@Example.COM' }))).status).toBe(200)
  })

  it('refuses every path and every route the app has, with an empty 403', async () => {
    const routes = app.routes.filter((route) => route.path !== '/*' && route.path !== '*').map((route) => [route.method === 'ALL' ? 'GET' : route.method, route.path.replace(/:[^/]+/g, 'x').replace('*', 'x')] as const)
    expect(routes.length).toBeGreaterThan(3)
    const others = ['/', '/walks', '/index.html', '/assets/app.js', '/manifest.webmanifest', '/icon-192.png', '/sw.js', '/favicon.ico', '/api', '/api/v1/health', '/no/such/path', '/cdn-cgi/access/logout'].map((path) => ['GET', path] as const)
    for (const [method, path] of [...routes, ...others]) await expectRefused(() => send(path, undefined, signedInEnv, method), 'no_token')
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) await expectRefused(() => send('/', undefined, signedInEnv, method), 'no_token')
  })

  it('refuses a token that is wrong in any one way, and logs a reason code only', async () => {
    const { privateKey: stranger } = await generateKeyPair('RS256')
    const good = await tokenWith()
    const [head, body, signature] = good.split('.') as [string, string, string]
    const unsigned = `${btoa(JSON.stringify({ alg: 'none' })).replace(/=/g, '')}.${body}.`
    const cases: [string, string][] = [
      ['bad_signature', await tokenWith({}, { key: stranger })],
      ['bad_signature', `${head}.${(await tokenWith({ sub: 'other' })).split('.')[1]}.${signature}`],
      ['unknown_key', await tokenWith({}, { kid: 'k2' })],
      ['wrong_audience', await tokenWith({ aud: ['another-app'] })],
      ['wrong_issuer', await tokenWith({ iss: 'https://other.example.com' })],
      ['expired', await tokenWith({ exp: seconds() - 5 })],
      ['not_yet_valid', await tokenWith({ nbf: seconds() + 60 })],
      ['wrong_owner', await tokenWith({ email: 'someone@example.com' })],
      ['wrong_owner', await tokenWith({ email: undefined })],
      ['bad_token', await tokenWith({ exp: undefined })],
      ['bad_token', await tokenWith({ nbf: undefined })],
      ['bad_token', unsigned],
      ['bad_token', 'not-a-token'],
    ]
    for (const [reason, token] of cases) await expectRefused(() => send('/api/v1/health', token), reason)
  })

  it('takes the token from the one header, never from a cookie, a query or another header', async () => {
    const token = await tokenWith()
    const elsewhere: Record<string, string>[] = [{ cookie: `CF_Authorization=${token}` }, { authorization: `Bearer ${token}` }, { 'x-signed-in-as': 'sp-dev-identity-marker' }]
    for (const headers of elsewhere) {
      await expectRefused(() => app.fetch(new Request(`http://localhost/api/v1/health?token=${token}`, { headers }), signedInEnv), 'no_token')
    }
  })

  it('refuses everyone when any one of the three secrets is missing or empty', async () => {
    const token = await tokenWith()
    for (const name of Object.keys(ACCESS) as (keyof typeof ACCESS)[]) {
      for (const value of [undefined, '', '  ']) {
        await expectRefused(() => send('/api/v1/health', token, { ...signedInEnv, [name]: value }), 'not_configured')
      }
    }
  })
})

describe("the team's keys", () => {
  it('are read from the team’s own address, kept, and fetched once more for a key id that is new', async () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] })
    const asked: string[] = []
    const keys = publishedKeys('team.example.com', async (url) => {
      asked.push(String(url))
      return Response.json({ keys: [] })
    })
    const config = accessConfig(ACCESS)!
    // A run of tokens with a key id nobody published makes one fetch, not one each.
    for (let i = 0; i < 5; i++) expect(await checkToken(await tokenWith({}, { kid: `k${i}` }), config, keys)).toBe('unknown_key')
    expect(asked).toEqual(['https://team.example.com/cdn-cgi/access/certs'])
    vi.setSystemTime(Date.now() + 31_000)
    for (let i = 0; i < 5; i++) expect(await checkToken(await tokenWith({}, { kid: 'k9' }), config, keys)).toBe('unknown_key')
    expect(asked).toHaveLength(2)
  })

  it('keep the door shut when they can not be read', async () => {
    const down = publishedKeys('team.example.com', () => Promise.reject(new TypeError('down')))
    expect(await checkToken(await tokenWith(), accessConfig(ACCESS)!, down)).toBe('keys_unavailable')
    const broken = publishedKeys('team.example.com', async () => new Response('no', { status: 500 }))
    expect(await checkToken(await tokenWith(), accessConfig(ACCESS)!, broken)).toBe('keys_unavailable')
  })
})

describe('the three values', () => {
  it('are read with or without the scheme, and refused when they can not be right', async () => {
    const config = accessConfig({ ...ACCESS, ACCESS_TEAM_DOMAIN: 'https://Team.example.com/' })!
    expect(config.team).toBe('team.example.com')
    expect(await checkToken(await tokenWith(), config, testKeys)).toBeNull()
    for (const bad of ['team', 'http://team.example.com', 'team.example.com/path', 'team.example.com@other.example.com']) {
      expect(accessConfig({ ...ACCESS, ACCESS_TEAM_DOMAIN: bad }), bad).toBeNull()
    }
    expect(accessConfig({ ...ACCESS, OWNER_EMAIL: 'nobody' })).toBeNull()
  })
})
