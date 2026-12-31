// The chain as a caller meets it: the health route, the one error shape, and the app's page for
// everything that is not the API. Who gets in is tested in src/worker/auth/.
import { describe, expect, it } from 'vitest'
import { ApiErrorBody, Health } from '../../src/shared/contracts/errors.ts'
import { FEATURE_NAMES } from '../../src/shared/features.ts'
import { call } from './app.ts'

describe('the chain', () => {
  it('answers GET /api/v1/health', async () => {
    const response = await call('/api/v1/health')
    expect(response.status).toBe(200)
    expect(Health.parse(await response.json())).toEqual({ ok: true })
  })

  it('answers an unknown API path with the one error shape, never the app page', async () => {
    for (const path of ['/api/v1/no-such-thing', '/api/v2/health', '/api/']) {
      const response = await call(path)
      expect(response.status, path).toBe(404)
      expect(ApiErrorBody.parse(await response.json()).code, path).toBe('not_found')
    }
  })

  it.each(FEATURE_NAMES)('mounts %s under /api/v1', async (name) => {
    // A feature with nothing built answers 404 in the one shape; a built one answers its own way.
    const response = await call(`/api/v1/${name}/no-such-route-in-any-feature`)
    expect(response.status).toBe(404)
    expect(ApiErrorBody.safeParse(await response.json()).success).toBe(true)
  })

  it('lets no answer of the API be kept, an error neither', async () => {
    const home = { id: 'sample-home-01', label: 'Home', lat: 30.5, lon: -39.5, address_text: null }
    const answers = [
      await call('/api/v1/health'),
      await call('/api/v1/start/points'),
      await call('/api/v1/start/home', { method: 'PUT', json: { ...home, lat: 'north' } }),
      await call('/api/v1/no-such-thing'),
      await call('/api/v2/health'),
    ]
    expect(answers.map((response) => response.status)).toEqual([200, 200, 400, 404, 404])
    for (const response of answers) expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it("takes a write from the app's own pages and from no other site", async () => {
    const send = (method: string, from?: string) => call('/api/v1/no-such-thing', { method, headers: from === undefined ? {} : { 'Sec-Fetch-Site': from } })
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      for (const from of ['cross-site', 'same-site', 'none']) {
        const response = await send(method, from)
        expect(response.status, `${method} ${from}`).toBe(422)
        expect(ApiErrorBody.parse(await response.json()).code).toBe('refused')
      }
      // Past the check, there is no such route.
      expect((await send(method, 'same-origin')).status, method).toBe(404)
      expect((await send(method)).status, method).toBe(404)
    }
    // A link to the app from anywhere still opens it.
    expect((await call('/', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(200)
  })

  it('hands every other path to the static files', async () => {
    for (const path of ['/', '/walks', '/assets/app.js']) {
      const response = await call(path)
      expect(response.status, path).toBe(200)
      expect(await response.text(), path).toContain('Shadowpaths')
    }
  })
})
