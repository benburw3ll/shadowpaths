import { Hono } from 'hono'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDatabase, env, rowsOf } from '../../../../tests/worker/db.ts'
import { SettingsAnswer } from '../../../shared/contracts/settings.ts'
import { handleError } from '../../lib/errors.ts'
import { loadSetting, loadSettings } from '../../lib/settings.ts'
import { routes } from './routes.ts'

const app = new Hono().route('/', routes).onError(handleError)
const put = (key: string, body: unknown) => app.request(`/${key}`, { method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, env)

beforeEach(emptyDatabase)

describe('settings', () => {
  it('lists every setting with its default, and the cap as read only', async () => {
    const { settings } = SettingsAnswer.parse(await (await app.request('/', undefined, env)).json())
    expect(settings.find((s) => s.key === 'ask.picks')).toMatchObject({ value: 3, stored: false, read_only: false })
    expect(settings.find((s) => s.key === 'ai.monthly_cap_usd')).toMatchObject({ value: 20, stored: true, read_only: true })
  })

  it('stores a value that fits, and the code reads it', async () => {
    expect((await put('ask.picks', { value: 5 })).status).toBe(200)
    expect(await loadSetting(env.DB, 'ask.picks')).toBe(5)
    expect((await loadSettings(env.DB))['ask.picks']).toBe(5)
  })

  it('refuses every ai. key, a value that does not fit and a key that is not one', async () => {
    for (const key of ['ai.monthly_cap_usd', 'ai.model', 'ai.anything']) expect((await put(key, { value: 500 })).status, key).toBe(422)
    expect((await put('ask.picks', { value: 'many' })).status).toBe(400)
    expect((await put('ask.nothing', { value: 1 })).status).toBe(404)
    expect(await rowsOf('SELECT key, value FROM settings')).toEqual([{ key: 'ai.monthly_cap_usd', value: '20' }])
  })

  it('has no cap when its row is gone, so nothing can be spent', async () => {
    await env.DB.prepare('DELETE FROM settings').run()
    expect(await loadSetting(env.DB, 'ai.monthly_cap_usd')).toBeUndefined()
  })
})
