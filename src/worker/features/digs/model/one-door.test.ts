// There is one door to the model, and no way to the money but the owner's own machine (hard rule 3;
// docs/adr/0006, decision 5). These tests read the code and try every route.
import { beforeEach, describe, expect, it } from 'vitest'
import { app, call } from '../../../../../tests/worker/app.ts'
import { emptyDatabase, rowsOf } from '../../../../../tests/worker/db.ts'
import { SETTING_KEYS, isAiKey } from '../../../../shared/settings/index.ts'
import { recordProviderLimit } from '../testing.ts'

const HERE = 'src/worker/features/digs/model/'

/** Every file of the app, the Worker and what they share, by its path from the root. */
const files = Object.entries(import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })).map(([path, text]) => ({ path: path.slice(1), text }))
const code = files.filter(({ path }) => !/\.test\.tsx?$/.test(path))
const holding = (pattern: RegExp) => code.filter(({ text }) => pattern.test(text)).map(({ path }) => path)

describe('the code', () => {
  it("imports the provider's library in one file, and reads the key there only", () => {
    expect(files.length).toBeGreaterThan(100)
    expect(holding(/@anthropic-ai\/sdk/)).toEqual([`${HERE}client.ts`])
    // env.ts declares the name.
    expect(holding(/MODEL_API_KEY/).sort()).toEqual([`${HERE}client.ts`, 'src/worker/env.ts'].sort())
    expect(holding(/api\.anthropic\.com/)).toEqual([`${HERE}client.ts`])
  })

  it('sends a request from one place, after the ledger', () => {
    expect(holding(/\bproviderClient\(/).sort()).toEqual([`${HERE}client.ts`, `${HERE}index.ts`])
    expect(holding(/\bclient\.send\(/)).toEqual([`${HERE}index.ts`])
  })

  it('lets only the dig reach the door, and never an ask', () => {
    const importers = holding(/from '[^']*\/model\/[^']*'/)
    expect(importers.filter((path) => !path.startsWith('src/worker/features/digs/'))).toEqual([])
    expect(holding(/features\/digs\/model|\.\.\/digs\/model/)).toEqual([])
    expect(code.some(({ path }) => path.startsWith('src/worker/features/ask/'))).toBe(true)
  })

  it('writes no `ai.` setting, and touches the ledger nowhere else', () => {
    expect(holding(/settingWrite\(\s*['"`]ai\./)).toEqual([])
    expect(holding(/(?:INTO|UPDATE|FROM)\s+ai_ledger|(?:insertRow|updateRow|deleteRows)\(\s*'ai_ledger'/).filter((path) => path !== `${HERE}ledger.ts` && path !== 'src/worker/features/digs/testing.ts')).toEqual([])
  })
})

describe('the API', () => {
  beforeEach(async () => {
    await emptyDatabase()
    await recordProviderLimit()
  })

  it('has no route that changes an `ai.` setting', { timeout: 60_000 }, async () => {
    const stored = () => rowsOf("SELECT key, value, updated_at FROM settings WHERE lower(trim(key)) LIKE 'ai.%' ORDER BY key")
    const before = await stored()
    expect(before).toHaveLength(2)

    const routes = [...new Set(app.routes.filter((route) => !['GET', 'HEAD', 'ALL'].includes(route.method)).map((route) => `${route.method} ${route.path}`))]
    expect(routes).toContain('PUT /api/v1/settings/:key')
    const aiKeys = SETTING_KEYS.filter(isAiKey)
    const value = 500
    for (const route of routes) {
      const [method, path] = route.split(' ') as [string, string]
      for (const key of ['ai.monthly_cap_usd', 'AI.monthly_cap_usd', '%20ai.provider_limit_usd']) {
        const to = path.replace(/:[A-Za-z_]+(\{[^}]*\})?\??/g, key)
        const plain = decodeURIComponent(key)
        for (const json of [{ value }, { key: plain, value }, { [plain]: value }, { settings: { [plain]: value } }, { settings: [{ key: plain, value }] }, [{ key: plain, value }]]) {
          await call(to, { method, json })
        }
      }
    }
    // And each `ai.` setting by name, on the route that does change settings.
    for (const key of aiKeys) expect((await call(`/api/v1/settings/${key}`, { method: 'PUT', json: { value } })).status).toBe(422)
    expect(await stored()).toEqual(before)
  })
})
