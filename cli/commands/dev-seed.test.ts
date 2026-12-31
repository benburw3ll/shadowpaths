// The local database from nothing: migrated, seeded, and read back through the same door every
// command uses. The one test here that starts the real wrangler, on a throwaway folder.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SAMPLE_HOME, sampleCounty } from '../../fixtures/sample-county/index.ts'
import { findDuplicate } from '../../src/worker/core/duplicates.ts'
import { type CommandIo, REPO_ROOT } from '../lib/command.ts'
import { openDatabase } from '../lib/d1.ts'
import { fakeIo } from '../lib/fake-io.ts'
import { runnerFor } from '../lib/run.ts'
import { command } from './dev-seed.ts'

describe('pnpm sp dev-seed', () => {
  let home: string
  let io: CommandIo
  let out: string[]

  beforeAll(() => {
    home = mkdtempSync(join(tmpdir(), 'sp-seed-'))
    const fake = fakeIo({ root: REPO_ROOT, env: { SP_DEV_HOME: home } })
    out = fake.out
    io = { ...fake.io, run: runnerFor(REPO_ROOT) }
  })
  afterAll(() => rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))

  it('fills an empty local database, and a second run adds nothing', { timeout: 60_000 }, async () => {
    await expect(openDatabase(io)).rejects.toThrow('has no tables yet')

    await command.run(['--home'], io)
    await command.run([], io)
    const places = sampleCounty().places!.length
    expect(out).toEqual(['The local database is migrated.', `The local database holds ${places} places.`, 'The local database is up to date.', `The local database holds ${places} places.`])

    const db = await openDatabase(io)
    try {
      const { results } = await db.prepare(`SELECT id FROM start_points WHERE kind = 'home' AND active = 1`).bind().all()
      expect(results).toEqual([{ id: SAMPLE_HOME.id }])
      // The rules of src/worker/core/ run over it as they do in the Worker.
      expect((await findDuplicate(db, { name: 'Example Mill Ruins', lat: 30.563, lon: -39.412, refs: [] }))?.rule).toBe('near-and-alike')
      expect(await db.writeAll([{ sql: 'UPDATE tags SET active = 0 WHERE slug = ?', params: ['water'] }])).toEqual({ rows_written: 1 })
    } finally {
      await db.close()
    }
  })
})
