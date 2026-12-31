// The one way an `ai.` setting changes, on a throwaway local database.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { REPO_ROOT } from '../lib/command.ts'
import { openDatabase } from '../lib/d1.ts'
import { type FakeIo, fakeIo } from '../lib/fake-io.ts'
import { runnerFor } from '../lib/run.ts'
import { command } from './ai-set.ts'
import { command as migrate } from './db-migrate-local.ts'

let home: string
let fake: FakeIo

beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), 'sp-ai-set-'))
  fake = fakeIo({ root: REPO_ROOT, env: { SP_DEV_HOME: home } })
  fake.io.run = runnerFor(REPO_ROOT)
  await migrate.run([], fake.io)
  fake.out.length = 0
}, 60_000)
afterAll(() => rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))

it('changes an `ai.` setting, says what it was, and refuses anything else', { timeout: 60_000 }, async () => {
  await command.run(['ai.monthly_cap_usd', '15'], fake.io)
  await command.run(['ai.dig_effort', 'low'], fake.io)
  expect(fake.out).toEqual(['ai.monthly_cap_usd was 20 and is now 15, in the local database.', 'ai.dig_effort was medium and is now low, in the local database.'])

  for (const [args, message] of [
    [['ai.monthly_cap_usd', 'plenty'], 'can not be that'],
    [['ai.monthly_cap_usd', '-1'], 'can not be that'],
    // One more find than a dig has outside calls for.
    [['ai.dig_max_finds', '11'], 'can not be that'],
    [['ai.prices', '{"read_on":"2026-12-31","models":{"some-model":{"input_per_mtok_usd":0,"output_per_mtok_usd":0,"web_search_per_1000_usd":0}}}'], 'can not be that'],
    [['ai.monthly_cap_usd'], 'one value'],
    [['ai.monthly_cap_usd', '1', '2'], 'one value'],
    [['ai.nothing', '1'], 'Name one of these'],
    [['ask.picks', '5'], 'Name one of these'],
    [[], 'ai.dig_reserve_usd'],
  ] as const) {
    await expect(command.run([...args], fake.io), args.join(' ')).rejects.toThrow(message)
  }

  const db = await openDatabase(fake.io)
  try {
    expect((await db.prepare('SELECT key, value FROM settings ORDER BY key').bind().all()).results).toEqual([
      { key: 'ai.dig_effort', value: '"low"' },
      { key: 'ai.monthly_cap_usd', value: '15' },
    ])
  } finally {
    await db.close()
  }
})
