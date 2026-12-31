// A seed from its file to the hosted database, with a stand-in for wrangler over a real SQLite with
// the real migrations. The file sits in a throwaway private folder, as the owner's does.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sampleWrites } from '../../fixtures/sample-county/index.ts'
import { SeedRecord } from '../../src/shared/contracts/seed.ts'
import { PICKABLE_SQL } from '../../src/worker/core/pickable.ts'
import { REPO_ROOT } from '../lib/command.ts'
import { FAKE_DEPLOYMENT, type FakeCheckout, fakeCheckout } from '../lib/fake-checkout.ts'
import type { FakeCall } from '../lib/fake-io.ts'
import type { RunResult } from '../lib/run.ts'
import { inline } from '../lib/sql.ts'
import { checkRecords } from '../seed/read.ts'
import { command as load } from './seed-load.ts'
import { command as terms } from './seed-terms.ts'

const EXAMPLE = readFileSync(join(REPO_ROOT, 'fixtures', 'seed', 'sample-county.seed.json'), 'utf8')
const seedOf = (records: unknown[]) => JSON.stringify({ format: 'shadowpaths-seed', version: 1, records })

let checkout: FakeCheckout
let hosted: DatabaseSync
beforeEach(() => {
  checkout = fakeCheckout()
  writeFileSync(join(checkout.privateDir, 'deploy.json'), JSON.stringify(FAKE_DEPLOYMENT))
  writeFileSync(join(checkout.privateDir, 'known.json'), EXAMPLE)
  hosted = new DatabaseSync(':memory:')
  for (const file of readdirSync(join(REPO_ROOT, 'migrations')).filter((name) => name.endsWith('.sql')).sort()) hosted.exec(readFileSync(join(REPO_ROOT, 'migrations', file), 'utf8'))
})
afterEach(() => {
  hosted.close()
  checkout.close()
})

function wrangler({ args }: FakeCall): Partial<RunResult> {
  const after = (flag: string) => args[args.indexOf(flag) + 1]!
  if (args.includes('--command')) return { stdout: JSON.stringify([{ results: hosted.prepare(after('--command')).all(), success: true }]) }
  hosted.exec(`BEGIN;\n${readFileSync(after('--file'), 'utf8')}\nCOMMIT;`)
  return { stdout: JSON.stringify([{ success: true, meta: { rows_written: 1 } }]) }
}

/** Runs a command and answers all it printed. */
async function run(command: typeof load, ...args: string[]): Promise<string> {
  const { io, out, err } = checkout.io({ onRun: wrangler })
  await command.run(args, io)
  return [...out, ...err].join('\n')
}
const rows = (sql: string) => hosted.prepare(sql).all().map((row) => ({ ...row }))
const placeNamed = (name: string) => rows(`SELECT state, retired_reason, source, source_ref FROM places WHERE name = '${name}'`)[0]

describe('the records of a seed', () => {
  it('takes the whole example', () => {
    const { records } = JSON.parse(EXAMPLE) as { records: unknown[] }
    const checked = checkRecords(records)
    expect(checked.refused).toEqual([])
    expect(checked.records).toHaveLength(records.length)
    expect(checked.records[0]).toMatchObject({ name: 'Testbury Quarry Pond', walked: 'yes', rating: 'loved' })
  })

  it('refuses what it can not take by its position, and never says what the record holds', () => {
    const secret = 'Mock Private Words'
    const checked = checkRecords([
      { ref: 'a', name: secret },
      { ref: 'b', rating: 'fine' },
      { ref: 'c', name: '  ', memo: null },
      { ref: 'd', name: secret, lat: 30.5 },
      { ref: 'e', name: secret, rating: secret },
      { ref: 'a', name: secret },
      { name: secret },
      { ref: 'f', name: secret, walked: 'no', rating: 'fine' },
      { ref: 'g', name: secret, walked_on: '2026-02-31' },
      secret,
      { ref: 'h', name: `${secret}\0` },
      { ref: 12, name: ` ${secret}\n two `, note: secret },
    ])
    expect(checked.refused).toEqual([
      { position: 2, why: 'has neither a name nor a memo' },
      { position: 3, why: 'has neither a name nor a memo' },
      { position: 4, why: 'has only one of lat and lon' },
      { position: 5, why: 'rating must be loved, fine or never-again' },
      { position: 6, why: 'has the same ref as a record before it' },
      { position: 7, why: 'has no ref' },
      { position: 8, why: 'says it was not walked, and has a rating or a day' },
      { position: 9, why: 'walked_on must be a day as YYYY-MM-DD' },
      { position: 10, why: 'is not a record' },
      { position: 11, why: 'name holds a character that can not be stored' },
    ])
    expect(checked.records.map(({ ref, name, walked }) => [ref, name, walked])).toEqual([
      ['a', secret, 'unknown'],
      ['12', `${secret} two`, 'unknown'],
    ])
    expect(checked.left_out).toBe(1)
    expect(SeedRecord.safeParse({ ref: 'z', name: 'Demo', lat: 30.5, lon: '-39.5' }).success).toBe(false)
  })
})

describe('pnpm sp seed-load', () => {
  it('loads the example, prints counts and no name, and a second load adds nothing', async () => {
    expect(await run(load, 'known.json', '--dry-run', '--remote')).toContain('nothing is written')
    expect(rows('SELECT id FROM places')).toEqual([])

    const said = await run(load, join(checkout.privateDir, 'known.json'), '--remote')
    for (const record of (JSON.parse(EXAMPLE) as { records: { name?: string; memo?: string }[] }).records) expect(said).not.toContain(record.name ?? record.memo)
    expect(said).toMatch(/ 6 {2}places added\n.* 5 {2}of them with no location/)
    expect(said).toMatch(/ 1 {2}tags dropped/)
    expect(said).toMatch(/ 0 {2}of 7 records refused/)

    expect(placeNamed('Testbury Quarry Pond')).toEqual({ state: 'unlocated', retired_reason: null, source: 'seed', source_ref: '1' })
    expect(placeNamed('Sample Pump House')).toMatchObject({ state: 'candidate' })
    expect(placeNamed('Demo Gravel Pit')).toMatchObject({ state: 'retired', retired_reason: 'never-again' })
    const walks = rows(`SELECT p.name, w.origin, w.walked_on, w.memo, c.rating, c.parking, c.people, c.access_problem, c.would_come_back, c.note
                          FROM walks w LEFT JOIN places p ON p.id = w.place_id LEFT JOIN cards c ON c.walk_id = w.id ORDER BY w.id`)
    const card = { origin: 'seed', walked_on: null, memo: null, rating: null, parking: null, people: null, access_problem: null, would_come_back: null, note: null }
    expect(walks).toHaveLength(5)
    expect(walks).toEqual(
      expect.arrayContaining([
        { ...card, name: 'Testbury Quarry Pond', rating: 'loved' },
        { ...card, name: null, memo: 'the walk along the old timber bridge' },
        { ...card, name: 'Sample Pump House', walked_on: '2024-10-05', rating: 'fine' },
        { ...card, name: 'Demo Gravel Pit', rating: 'never-again' },
        { ...card, name: 'Fixture Fire Lookout' },
      ]),
    )
    expect(rows('SELECT tag_slug FROM place_tags ORDER BY tag_slug')).toEqual([{ tag_slug: 'industrial' }, { tag_slug: 'nature' }, { tag_slug: 'water' }])
    expect(rows(`SELECT p.id FROM places p WHERE ${PICKABLE_SQL}`)).toEqual([])

    const count = () => rows('SELECT (SELECT count(*) FROM places) AS places, (SELECT count(*) FROM walks) AS walks, (SELECT count(*) FROM cards) AS cards, (SELECT count(*) FROM place_sources) AS sources, (SELECT count(*) FROM checks) AS checks')
    const before = count()
    expect(await run(load, 'known.json', '--remote')).toMatch(/ 7 {2}records already there/)
    expect(count()).toEqual(before)
    // The working files went with the command.
    expect(readdirSync(checkout.privateDir).sort()).toEqual(['deploy.json', 'known.json'])
  })

  it('joins a place that is in the list already, and keeps two of one name apart', async () => {
    for (const { sql, params } of sampleWrites()) hosted.exec(inline(sql, params))
    writeFileSync(
      join(checkout.privateDir, 'near.json'),
      `\ufeff${seedOf([
        { ref: 'near', name: 'The Example Mill Ruins', lat: 30.5633, lon: -39.4121, rating: 'fine' },
        { ref: 'one', name: 'Mock Bridge' },
        { ref: 'two', name: 'mock bridge', walked: 'yes' },
        { ref: 'three' },
      ])}`,
    )
    const said = await run(load, 'near.json', '--remote')
    expect(said).toMatch(/ 2 {2}places added/)
    expect(said).toMatch(/ 1 {2}places already in the list from another source/)
    expect(said).toMatch(/ 2 {2}records share a name/)
    expect(said).toMatch(/ 1 {2}of 4 records refused\nRecord 4 has neither a name nor a memo\./)
    expect(rows(`SELECT p.name, p.state, p.source, (SELECT count(*) FROM walks w WHERE w.place_id = p.id) AS walks FROM place_sources ps JOIN places p ON p.id = ps.place_id WHERE ps.source = 'seed' AND ps.source_ref = 'near'`)).toEqual([
      { name: 'Example Mill Ruins', state: 'checked', source: 'osm', walks: 1 },
    ])
  })

  it('has no default path, and refuses one inside a checkout or a file that is no seed', async () => {
    const inside = join(checkout.root, 'data')
    mkdirSync(inside)
    writeFileSync(join(inside, 'known.json'), EXAMPLE)
    writeFileSync(join(checkout.privateDir, 'broken.json'), '{ "records": [ Mock Private Words')
    writeFileSync(join(checkout.privateDir, 'other.json'), '["Mock Private Words"]')
    await expect(run(load, '--remote')).rejects.toThrow('There is no default')
    await expect(run(load, join(inside, 'known.json'), '--remote')).rejects.toThrow('inside a checkout')
    await expect(run(load, join(inside, 'not-there.json'), '--remote')).rejects.toThrow('inside a checkout')
    await expect(run(load, 'nothing.json', '--remote')).rejects.toThrow('no such file')
    await expect(run(load, 'other.json', '--remote')).rejects.toThrow('not a seed')
    const reason: Error = await run(load, 'broken.json', '--remote').then(() => expect.fail('it was taken'), (error: Error) => error)
    expect(reason.message).toContain('not valid JSON')
    expect(reason.message).not.toContain('Mock')
    expect(rows('SELECT id FROM places')).toEqual([])
  })

  it('writes nowhere until it is told which database, and never to the checkout by default', async () => {
    for (const flags of [[], ['--dry-run'], ['--remote', '--local']]) {
      const { io, calls } = checkout.io({ onRun: wrangler })
      await expect(load.run(['known.json', ...flags], io)).rejects.toThrow('Say which database')
      expect(calls).toEqual([])
    }
    expect(existsSync(join(checkout.root, '.dev-home'))).toBe(false)
    expect(rows('SELECT id FROM places')).toEqual([])
  })

  it('loads a long file in batches that never part a place from its walk', async () => {
    writeFileSync(join(checkout.privateDir, 'long.json'), seedOf(Array.from({ length: 4000 }, (_, i) => ({ ref: `r${i}`, name: `Sample Place ${i}`, rating: 'fine' }))))
    const { io, calls } = checkout.io({
      onRun: (call) => {
        const answer = wrangler(call)
        expect(rows(`SELECT count(*) AS n FROM places p WHERE NOT EXISTS (SELECT 1 FROM walks w JOIN cards c ON c.walk_id = w.id WHERE w.place_id = p.id)`)).toEqual([{ n: 0 }])
        return answer
      },
    })
    await load.run(['long.json', '--remote'], io)
    expect(rows('SELECT count(*) AS n FROM walks')).toEqual([{ n: 4000 }])
    expect(calls.filter((call) => call.args.includes('--file')).length).toBe(4)
  })
})

describe('pnpm sp seed-terms', () => {
  it('writes one name a line after what is there, and prints only counts', async () => {
    const list = join(checkout.privateDir, 'place-terms.txt')
    writeFileSync(list, '# by hand\nMock Schoolhouse')
    writeFileSync(join(checkout.privateDir, 'odd.json'), seedOf([{ ref: '1', name: '#9 Demo  Mine' }, { ref: '2', name: 'demo mine', lat: 30.5 }, { name: 'Fixture' }, { ref: '3', name: '???' }, 'x', { ref: '4', memo: 'a note' }]))

    expect(await run(terms, 'known.json')).toBe('5 names added to the list of place names, 1 there already.')
    expect(await run(terms, 'odd.json')).toMatch(/^3 names added to the list of place names, 0 there already\.\n1 of those added are a single word/)
    expect(readFileSync(list, 'utf8').split('\n')).toEqual(['# by hand', 'Mock Schoolhouse', 'Testbury Quarry Pond', 'Sample Pump House', 'Example Hidden Falls', 'Demo Gravel Pit', 'Fixture Fire Lookout', '9 Demo Mine', 'demo mine', 'Fixture', ''])
    expect(await run(terms, 'known.json')).toBe('0 names added to the list of place names, 6 there already.')
  })
})
