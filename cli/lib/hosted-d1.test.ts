// The hosted database's door, with a stand-in for wrangler that answers as `wrangler d1 execute
// --remote` does: rows for a command, only a count for a file.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sampleCounty, sampleWrites } from '../../fixtures/sample-county/index.ts'
import { findDuplicate } from '../../src/worker/core/duplicates.ts'
import { REPO_ROOT } from './command.ts'
import { openDatabase } from './d1.ts'
import { FAKE_DEPLOYMENT, type FakeCheckout, fakeCheckout } from './fake-checkout.ts'
import type { FakeCall } from './fake-io.ts'
import type { RunResult } from './run.ts'
import { inline, tablesFirst } from './sql.ts'

let checkout: FakeCheckout
let hosted: DatabaseSync
beforeEach(() => {
  checkout = fakeCheckout()
  writeFileSync(join(checkout.privateDir, 'deploy.json'), JSON.stringify(FAKE_DEPLOYMENT))
  hosted = new DatabaseSync(':memory:')
  for (const file of readdirSync(join(REPO_ROOT, 'migrations')).filter((name) => name.endsWith('.sql')).sort()) hosted.exec(readFileSync(join(REPO_ROOT, 'migrations', file), 'utf8'))
})
afterEach(() => {
  hosted.close()
  checkout.close()
})

function wrangler({ args }: FakeCall): Partial<RunResult> {
  const after = (flag: string) => args[args.indexOf(flag) + 1]!
  expect(args.slice(0, 4)).toEqual(['d1', 'execute', 'DB', '--remote'])
  expect(JSON.parse(readFileSync(after('--config'), 'utf8'))).toMatchObject({ account_id: FAKE_DEPLOYMENT.account_id, d1_databases: [{ database_id: FAKE_DEPLOYMENT.database_id }] })
  try {
    if (args.includes('--command')) return { stdout: JSON.stringify([{ results: hosted.prepare(after('--command')).all(), success: true, meta: {} }]) }
    const before = hosted.prepare('SELECT total_changes() AS n').get() as { n: number }
    hosted.exec(`BEGIN;\n${readFileSync(after('--file'), 'utf8')}\nCOMMIT;`)
    const rows_written = (hosted.prepare('SELECT total_changes() AS n').get() as { n: number }).n - before.n
    return { stdout: JSON.stringify([{ results: [{ 'Rows written': rows_written }], success: true, meta: { rows_written } }]) }
  } catch (error) {
    if (hosted.isTransaction) hosted.exec('ROLLBACK')
    return { code: 1, stdout: JSON.stringify({ error: { text: `${(error as Error).message}: SQLITE_CONSTRAINT near 'private words'` } }) }
  }
}

describe('the hosted database', () => {
  it('takes a bulk write as one file, reads rows, and leaves no file behind', async () => {
    const fake = checkout.io({ onRun: wrangler })
    const db = await openDatabase(fake.io, { remote: true })
    try {
      const { rows_written } = await db.writeAll(sampleWrites({ home: true }))
      expect(rows_written).toBeGreaterThan(sampleCounty().places!.length)
      expect(fake.calls.filter((call) => call.tool === 'wrangler')).toHaveLength(1)

      // The rules of src/worker/core/ run over it as they do in the Worker.
      expect((await findDuplicate(db, { name: 'Example Mill Ruins', lat: 30.563, lon: -39.412, refs: [] }))?.rule).toBe('near-and-alike')
      const odd = `it's; DROP TABLE places; -- "?" /* ? */ \n é`
      await db.batch([db.prepare('UPDATE places SET summary = ?').bind(odd)])
      expect(await db.prepare('SELECT DISTINCT summary FROM places WHERE summary = ?').bind(odd).first()).toEqual({ summary: odd })

      // Nothing from a row is in the error.
      const refused: Error = await db.writeAll([{ sql: 'INSERT INTO tags (slug) VALUES (?)', params: ['water'] }]).then(() => expect.fail('it was taken'), (reason: Error) => reason)
      expect(refused.message).toMatch(/^The hosted database refused\. (NOT NULL|UNIQUE) constraint failed: tags\.\w+$/)
    } finally {
      await db.close()
    }
    expect(readdirSync(checkout.privateDir)).toEqual(['deploy.json'])
  })
})

describe('values written into a statement', () => {
  it('replaces only the places that count, and only when each has a value', () => {
    expect(inline(`SELECT '?', "?", ? -- ?\n, ? /* ? */`, ["o'clock", null])).toBe(`SELECT '?', "?", 'o''clock' -- ?\n, NULL /* ? */`)
    expect(inline('SELECT ?1, ?2, ?1', [1, 2.5])).toBe('SELECT 1, 2.5, 1')
    expect(() => inline('SELECT ?', [])).toThrow('more places')
    expect(() => inline('SELECT 1', [1])).toThrow('more values')
    expect(() => inline('SELECT ?', ['a\0b'])).toThrow('zero byte')
  })
})

describe('a dump in an order that loads', () => {
  it('moves the tables up and nothing else, whatever a text holds', () => {
    const [table, row, index] = ['\nCREATE TABLE b (id);', "\nINSERT INTO a VALUES('x;\nCREATE TABLE c (id); it''s');", '\nCREATE INDEX i ON a (id);']
    expect(tablesFirst(`PRAGMA x;\nCREATE TABLE a (id);${row}${table}${index}\n`)).toBe(`PRAGMA x;\nCREATE TABLE a (id);${table}${row}${index}\n`)
  })
})
