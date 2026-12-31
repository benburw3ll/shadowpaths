// A pull, end to end on the invented state: the real reader on an extract the test builds, the real
// database on a throwaway folder, and no network.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { at } from '../../fixtures/check/scene.ts'
import { landPage, zzExtract, zzMap } from '../../fixtures/sources/index.ts'
import type { SettingKey, SettingValue } from '../../src/shared/settings/index.ts'
import { retire, writesOf } from '../../src/worker/core/places.ts'
import type { Write } from '../../src/worker/core/writes.ts'
import { SEEDED_SETTINGS, SEEDED_TAGS } from '../../src/worker/db/seeded.ts'
import { TABLE_NAMES } from '../../src/worker/db/schema/index.ts'
import { insertRow } from '../../src/worker/core/writes.ts'
import { settingWrite } from '../../src/worker/lib/settings.ts'
import { REPO_ROOT } from '../lib/command.ts'
import { type Database, openDatabase } from '../lib/d1.ts'
import { type FakeCheckout, fakeCheckout } from '../lib/fake-checkout.ts'
import { fakeIo } from '../lib/fake-io.ts'
import { runnerFor } from '../lib/run.ts'
import { DEFAULT_KINDS } from '../sources/kinds.ts'
import { KnownPlaces } from '../sources/known.ts'
import { command as migrate } from './db-migrate-local.ts'
import { command as pull } from './sources-pull.ts'

const EARLIER = '2026-12-01T12:00:00.000Z'
const TIME = { timeout: 60_000 }
let checkout: FakeCheckout
let home: string

function io(onFetch?: (url: string, init?: RequestInit) => Response) {
  const fake = fakeIo({ root: REPO_ROOT, env: { SP_DEV_HOME: home }, onFetch })
  const [real, elsewhere] = [runnerFor(REPO_ROOT), runnerFor(checkout.root)]
  fake.io.run = (tool, args, options) => (tool === 'git' ? elsewhere : real)(tool, args, options)
  return fake
}
async function withDb<T>(run: (db: Database) => Promise<T>): Promise<T> {
  const db = await openDatabase(io().io)
  try {
    return await run(db)
  } finally {
    await db.close()
  }
}
const rows = <T = Record<string, unknown>>(sql: string, ...values: unknown[]) => withDb(async (db) => (await db.prepare(sql).bind(...values).all<T>()).results)
const set = <K extends SettingKey>(key: K, value: SettingValue<K>) => withDb((db) => db.writeAll([settingWrite(key, value, EARLIER)]))
const run = async (...args: string[]) => {
  const fake = io()
  await pull.run(args, fake.io)
  return fake.out.join('\n')
}
const place = async (name: string) => (await rows('SELECT * FROM places WHERE name = ?', name))[0]!
const tagsOf = async (name: string) => (await rows<{ tag_slug: string }>('SELECT tag_slug FROM place_tags JOIN places ON id = place_id WHERE name = ? ORDER BY tag_slug', name)).map(({ tag_slug }) => tag_slug)

/** The private folder with the state's two files in it, as an earlier pull would have left them. */
function keep(map = zzExtract(), land = landPage()): void {
  mkdirSync(join(checkout.privateDir, 'sources'), { recursive: true })
  writeFileSync(join(checkout.privateDir, 'sources', 'zz-latest.osm.pbf'), map)
  writeFileSync(join(checkout.privateDir, 'sources', 'padus-zz.ndjson'), `${land}\n`)
}

beforeAll(async () => {
  checkout = fakeCheckout()
  home = mkdtempSync(join(tmpdir(), 'sp-pull-'))
  await migrate.run([], io().io)
}, 60_000)
afterAll(() => {
  checkout.close()
  rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
})
beforeEach(async () => {
  keep()
  await withDb((db) =>
    db.writeAll([
      ...[...TABLE_NAMES].reverse().map((table) => ({ sql: `DELETE FROM ${table}`, params: [] })),
      ...SEEDED_TAGS.map((row) => insertRow('tags', row)),
      ...SEEDED_SETTINGS.map((row) => insertRow('settings', row)),
      settingWrite('sources.states', ['zz'], EARLIER),
    ]),
  )
})

describe('sources-pull osm', () => {
  it('makes the mill a checked place with its pull-off and its evidence, and leaves the rest out by its rules', TIME, async () => {
    const said = await run('osm', 'zz')
    const mill = await place('Example Mill Ruins')
    expect(mill).toMatchObject({ state: 'checked', access: 'walkable', access_source: 'padus', dogs: 'allowed', dogs_note: 'on a lead', land_kind: 'state-forest', summary: 'Ruins.', source: 'osm', source_ref: 'node/-1' })
    expect(await tagsOf('Example Mill Ruins')).toEqual(['ruins'])
    expect(await rows('SELECT kind, reach, entrance_note, note FROM parking_spots WHERE place_id = ? ORDER BY reach', mill.id)).toEqual([
      { kind: 'pull-off', reach: 'routed', entrance_note: 'Through the gap.', note: 'Gravel.' },
      { kind: 'lot', reach: 'unknown', entrance_note: null, note: null },
    ])
    const checks = await rows<{ fact: string; source: string; evidence_url: string | null }>('SELECT DISTINCT fact, source, evidence_url FROM checks WHERE place_id = ?', mill.id)
    expect(new Set(checks.map(({ fact }) => fact))).toEqual(new Set(['location', 'parking', 'reach', 'access', 'dogs', 'walk-m', 'isolated']))
    expect(checks).toContainEqual({ fact: 'location', source: 'osm', evidence_url: 'https://www.openstreetmap.org/node/-1' })

    // Somebody's own kiln, and a ruin with no name, are not in the list. Both are counted.
    expect(await rows("SELECT name FROM places WHERE name LIKE '%Kiln%'")).toEqual([])
    expect(said).toContain('Skipped: 1 with no name, 1 marked private.')
    // The counts are by tag and by source, and no name is printed.
    expect(said).toMatch(/ruins +0 candidates, 1 checked/)
    expect(said).toMatch(/osm +0 candidates, 3 checked/)
    for (const { tags } of zzMap) if (tags.name) expect(said).not.toContain(tags.name)
    expect(said).not.toMatch(/Forest|County|node\/|way\//)
  })

  it('makes a long line one place for each way in more than five kilometres apart', TIME, async () => {
    await run('osm', 'zz')
    const line = await rows<{ id: string; source_ref: string }>("SELECT id, source_ref, state, access, land_kind FROM places WHERE name = 'Sample Line' ORDER BY source_ref")
    expect(line).toMatchObject([
      { source_ref: 'way/-30', state: 'checked', access: 'walkable', land_kind: 'public-way' },
      { source_ref: 'way/-32', state: 'checked', access: 'walkable', land_kind: 'public-way' },
    ])
    // The first lot is gone and another is 2.5 km along: the same two places, one with its way in moved.
    const [lot, line_at] = [zzMap.find(({ ref }) => ref === 'node/-33')!, await rows<{ lon: number }>("SELECT lon FROM places WHERE source_ref = 'way/-30'")]
    keep(zzExtract([...zzMap.filter((feature) => feature !== lot), { ...lot, ref: 'node/-35', shape: { type: 'point', at: at([30, 3000], { lat: 30.4, lon: -39.6 }) } }]))
    await run('osm', 'zz')
    const again = await rows<{ id: string; lon: number; state: string }>("SELECT id, lon, state FROM places WHERE name = 'Sample Line' ORDER BY source_ref")
    expect(again).toMatchObject(line.map(({ id }) => ({ id, state: 'checked' })))
    expect(again[0]!.lon).toBeGreaterThan(line_at[0]!.lon + 0.02)
  })

  it('knows a place by its record, by an id it shares, and by a like name close by', TIME, async () => {
    const said = await run('osm', 'zz')
    // Two features of the map with like names, sixty metres apart, are one place with two records.
    expect(await rows("SELECT source_ref FROM place_sources WHERE source = 'osm' AND place_id = (SELECT id FROM places WHERE name = 'Example Mill Ruins') ORDER BY source_ref")).toEqual([{ source_ref: 'node/-1' }, { source_ref: 'node/-9' }])
    expect(said).toContain('3 new, 1 already in the list')

    const known = await withDb((db) => KnownPlaces.read(db))
    const { id } = await place('Example Mill Ruins')
    const rule = (refs: { source: string; source_ref: string }[], name = 'Another Name', lat: number | null = null) => {
      const found = known.match({ name, lat, lon: lat === null ? null : -39.412, refs })
      return found && [found.rule, found.entry.draft.place.id === id]
    }
    expect(rule([{ source: 'osm', source_ref: 'node/-1' }])).toEqual(['same-record', true])
    // The map names an encyclopedia's item for it, so that item is this place too.
    expect(rule([{ source: 'dig', source_ref: 'x' }, { source: 'wikidata', source_ref: 'Q0001' }])).toEqual(['shared-identifier', true])
    expect(rule([{ source: 'dig', source_ref: 'x' }], 'example mill ruins', 30.564)).toEqual(['near-and-alike', true])
    expect(rule([{ source: 'dig', source_ref: 'x' }], 'example mill ruins', 30.566)).toBeNull()

    // Again, with nothing new: every record is known, and no place is made.
    expect(await run('osm', 'zz')).toContain('0 new, 4 already in the list')
    expect(await rows('SELECT 1 FROM places')).toHaveLength(3)

    // The mill is gone from the map: the place stays, and the pull says how many like it there are.
    keep(zzExtract([...zzMap.filter(({ tags }) => tags.historic !== 'ruins'), { ref: 'node/-50', tags: { historic: 'ruins', name: 'Demo Fort' }, shape: { type: 'point', at: { lat: 30.6, lon: -39.4 } } }]))
    expect(await run('osm', 'zz')).toContain('1 places this source had before were not in it this time')
    expect(await place('Example Mill Ruins')).toMatchObject({ state: 'checked' })
  })

  it('leaves a retired place retired, though the source lists it again', TIME, async () => {
    await run('osm', 'zz')
    const { id } = await place('Example Mill Ruins')
    await withDb(async (db) => {
      const { draft } = (await KnownPlaces.read(db)).get(id as string)!
      await db.writeAll(writesOf(retire(draft, 'never-again', { source: 'card', checked_at: EARLIER })))
    })
    expect(await run('osm', 'zz')).toContain('2 retired before and left so')
    expect(await place('Example Mill Ruins')).toMatchObject({ state: 'retired', retired_reason: 'never-again' })
    expect(await rows('SELECT 1 FROM places')).toHaveLength(3)
  })
})

describe('sources-pull padus', () => {
  it('brings open parks with a park tag and never an odd one, each with its pin by its parking', TIME, async () => {
    const said = await run('padus', 'zz')
    const parks = await rows<{ name: string; state: string }>("SELECT p.name, p.state, p.land_kind, group_concat(t.tag_slug) AS tags FROM places p JOIN place_tags t ON t.place_id = p.id GROUP BY p.id ORDER BY p.name")
    expect(parks).toEqual([
      { name: 'Demo County Park', state: 'checked', land_kind: 'county-park', tags: 'other-park' },
      { name: 'Example State Forest', state: 'checked', land_kind: 'state-forest', tags: 'nature' },
      { name: 'Fixture State Park', state: 'checked', land_kind: 'state-park', tags: 'state-park' },
    ])
    expect(said).toContain('Skipped: 1 with no name, 1 not open to the public.')
    expect(await rows("SELECT s.reach FROM parking_spots s JOIN places p ON p.id = s.place_id WHERE p.name = 'Demo County Park'")).toEqual([{ reach: 'adjacent' }])
    for (const { name } of parks) expect(said).not.toContain(name)
  })
})

describe('the day limit', () => {
  it('stops at the rows a day may have, and carries on the next day without writing a row twice', TIME, async () => {
    await set('sources.rows_per_day', 300)
    expect(await run('osm', 'zz')).toContain('Stopped for the day')
    const [paused] = await rows<{ id: string; rows_written: number; resume_at: string }>('SELECT * FROM source_pulls')
    expect(paused).toMatchObject({ source: 'osm', state_key: 'zz', status: 'paused', finished_at: null })
    expect(paused!.resume_at).toMatch(/^(node|way)\/-\d+ \d{4}-\d\d-\d\d \d+$/)
    expect(paused!.rows_written).toBeLessThanOrEqual(300)
    const before = await rows<{ id: string }>('SELECT id FROM checks')
    expect(before.length).toBeGreaterThan(0)

    // The same day there is no room left for a place.
    const again = await run('osm', 'zz')
    expect(again).toContain('used up')
    // The next day it starts after the last place it wrote.
    await withDb((db) => db.writeAll([{ sql: `UPDATE source_pulls SET started_at = ?, resume_at = replace(resume_at, substr(?, 1, 10), '2026-12-01')`, params: [EARLIER, new Date().toISOString()] } satisfies Write]))
    await set('sources.rows_per_day', 5000)
    expect(await run('osm', 'zz')).toContain('Done.')
    expect(await rows('SELECT status, resume_at FROM source_pulls')).toEqual([{ status: 'done', resume_at: null }])
    // Every fact of every place was written once: nothing the first run did was done again.
    expect(await rows("SELECT place_id, fact FROM checks WHERE fact IN ('access', 'dogs', 'walk-m') GROUP BY place_id, fact HAVING count(*) > 1 AND place_id <> (SELECT id FROM places WHERE name = 'Example Mill Ruins')")).toEqual([])
    expect(await rows('SELECT 1 FROM places')).toHaveLength(3)
  })
})

describe('what it refuses', () => {
  it('refuses a state that is not on, a source it does not know, and a private folder in a checkout', TIME, async () => {
    await expect(run('osm', 'yy')).rejects.toThrow('not on')
    await expect(run('maps', 'zz')).rejects.toThrow('takes a source')
    await expect(run('osm', 'zz', '--force')).rejects.toThrow('takes a source')
    const inside = join(checkout.root, 'downloads')
    mkdirSync(inside)
    checkout.git('config', '--local', 'shadowpaths.private-dir', inside)
    try {
      await expect(run('osm', 'zz')).rejects.toThrow('inside a checkout')
    } finally {
      checkout.git('config', '--local', 'shadowpaths.private-dir', checkout.privateDir)
    }
    expect(readdirSync(inside)).toEqual([])
  })

  it("adds the kinds that are missing, and never changes the owner's own", TIME, async () => {
    await withDb((db) => db.writeAll([insertRow('source_kinds', { source: 'osm', kind: 'historic=ruins', tag_slug: 'quirky' })]))
    await run('osm', 'zz')
    expect(await tagsOf('Example Mill Ruins')).toEqual(['quirky'])
    expect(await rows('SELECT 1 FROM source_kinds')).toHaveLength(DEFAULT_KINDS.length)
  })

  it('fetches a file that is not there, naming the app, and keeps nothing of one that broke off', TIME, async () => {
    const land = join(checkout.privateDir, 'sources', 'padus-zz.ndjson')
    rmSync(land)
    const asked: { url: string; agent: string | null; where: string | null }[] = []
    const answer = (response: () => Response) =>
      io((url, init) => {
        asked.push({ url, agent: new Headers(init?.headers).get('user-agent'), where: new URLSearchParams(String(init?.body)).get('where') })
        return response()
      })
    await expect(pull.run(['osm', 'zz'], answer(() => new Response('busy', { status: 503 })).io)).rejects.toThrow('answered with an error (503)')
    await expect(pull.run(['osm', 'zz'], answer(() => Response.json({ error: { code: 400 } })).io)).rejects.toThrow('not land')
    expect(readdirSync(join(checkout.privateDir, 'sources'))).toEqual(['zz-latest.osm.pbf'])
    // A page that says there is more is followed by another, however few it holds.
    const pages = [landPage().replace('{', '{"exceededTransferLimit":true,'), landPage([])]
    await pull.run(['osm', 'zz'], answer(() => new Response(pages.shift())).io)
    expect(pages).toEqual([])
    expect(readFileSync(land, 'utf8')).toContain('Example State Forest')
    expect(asked.at(-1)).toMatchObject({ url: expect.stringMatching(/\/query$/), agent: expect.stringMatching(/^Shadowpaths\//), where: "State_Nm='ZZ' AND Category='Fee'" })
  })
})
