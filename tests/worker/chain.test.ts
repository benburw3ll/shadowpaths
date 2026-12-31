// The chain as a caller meets it: the health route, the one error shape, and the app's page for
// everything that is not the API.
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { ApiErrorBody, Health } from '../../src/shared/contracts/errors.ts'
import { FEATURE_NAMES } from '../../src/shared/features.ts'
import { createApp } from '../../src/worker/app.ts'

const app = createApp()
const call = (path: string, init?: RequestInit) => app.fetch(new Request(`http://localhost${path}`, init), env)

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

  it('hands every other path to the static files', async () => {
    for (const path of ['/', '/walks', '/assets/app.js']) {
      const response = await call(path)
      expect(response.status, path).toBe(200)
      expect(await response.text(), path).toContain('Shadowpaths')
    }
  })
})
