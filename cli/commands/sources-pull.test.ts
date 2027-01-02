// A pull, end to end on the invented state: the real reader on an extract the test builds, the real
// database on a throwaway folder, and no network.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { at } from '../../fixtures/check/scene.ts'
import { itemsAnswer, landPage, listingsPage, zzExtract, zzMap } from '../../fixtures/sources/index.ts'
import type { SettingKey, SettingValue } from '../../src/shared/settings/index.ts'
import { retire, setFact, writesOf } from '../../src/worker/core/places.ts'
import { EXTRA_SQL, PICKABLE_SQL } from '../../src/worker/core/pickable.ts'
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
import { writtenOn } from '../sources/pull.ts'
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
  writeFileSync(join(checkout.privateDir, 'sources', 'nrhp-zz.ndjson'), `${listingsPage()}\n`)
  rmSync(join(checkout.privateDir, 'sources', 'wikidata-zz.ndjson'), { force: true })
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

  it('never loosens what a dig read of a place', TIME, async () => {
    await run('osm', 'zz')
    const { id } = await place('Example Mill Ruins')
    const read = { source: 'dig', checked_at: EARLIER, evidence_url: 'https://example.com/digs/mill' }
    await withDb(async (db) => {
      const { draft } = (await KnownPlaces.read(db)).get(id as string)!
      await db.writeAll(writesOf(setFact(setFact(draft, { fact: 'access', value: 'view-only', ...read }), { fact: 'dogs', value: 'banned', ...read })))
    })
    await run('osm', 'zz')
    expect(await place('Example Mill Ruins')).toMatchObject({ access: 'view-only', access_source: 'dig', dogs: 'banned', dogs_source: 'dig' })
    expect(await rows(`SELECT p.id FROM places p WHERE p.id = ? AND ${PICKABLE_SQL}`, id)).toEqual([])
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

describe('sources-pull wikidata and nrhp', () => {
  const NAMES = /Example Mill|Mockford|Kiln|Q000|0000000/
  /** Wikidata's own answers, with how many were being asked for at once. */
  async function askWikidata() {
    const asked: { url: string; agent: string | null; query: string }[] = []
    const fake = io((url, init) => {
      const query = new URLSearchParams(String(init?.body)).get('query') ?? ''
      asked.push({ url, agent: new Headers(init?.headers).get('user-agent'), query })
      return new Response(itemsAnswer(/wd:(Q\d+)/.exec(query)![1]!))
    })
    await pull.run(['wikidata', 'zz'], fake.io)
    return { asked, said: fake.out.join('\n') }
  }
  const sourcesOf = (name: string) => rows("SELECT s.source, s.source_ref, s.name, s.url FROM place_sources s JOIN places p ON p.id = s.place_id WHERE p.name = ? AND s.source_ref <> 'node/-9' AND s.name IS NOT NULL ORDER BY s.source", name)

  it('joins an item to the place the map says it is, and takes its line and its article address', TIME, async () => {
    await run('osm', 'zz')
    const before = await place('Example Mill Ruins')
    const { asked, said } = await askWikidata()
    const mill = await place('Example Mill Ruins')
    // One place, with each source's own name for it, still where the map's own shape has it.
    expect(mill).toMatchObject({ id: before.id, lat: before.lat, lon: before.lon, state: 'checked', summary: 'ruined flour mill by a stream' })
    const known = [
      { source: 'osm', source_ref: 'node/-1', name: 'Example Mill Ruins', url: 'https://www.openstreetmap.org/node/-1' },
      { source: 'wikidata', source_ref: 'Q0001', name: 'Example Mill', url: 'https://en.wikipedia.org/wiki/Example_Mill_Ruins' },
    ]
    expect(await sourcesOf('Example Mill Ruins')).toEqual(known)

    // Only the query service is asked, by name, and never for an article's words.
    expect(new Set(asked.map(({ url }) => url))).toEqual(new Set(['https://query.wikidata.org/sparql']))
    for (const { agent, query } of asked) {
      expect(agent).toMatch(/^Shadowpaths\//)
      expect(query).toContain('"US-ZZ"')
    }
    expect(said).toContain('1 with no name.')
    expect(said).toMatch(/wikidata +1 candidates, 1 checked/)
    expect(said).not.toMatch(NAMES)

    // The map again: it knows the item by its number alone, and the article's address stays.
    await run('osm', 'zz')
    expect(await sourcesOf('Example Mill Ruins')).toEqual(known)
    expect(await place('Example Mill Ruins')).toMatchObject({ summary: 'ruined flour mill by a stream' })
  })

  it('takes the place where the map has it when the map comes second', TIME, async () => {
    await askWikidata()
    expect((await place('Example Mill')).lat).toBeGreaterThan(30.564)
    await run('osm', 'zz')
    expect((await place('Example Mill')).lat).toBeCloseTo(30.563, 6)
    expect(await rows("SELECT 1 FROM place_sources WHERE name IS NOT NULL AND place_id = (SELECT id FROM places WHERE name = 'Example Mill')")).toHaveLength(3)
  })

  it('leaves a listed house out, counts it, and keeps any listing of a place in the list', TIME, async () => {
    await run('osm', 'zz')
    const said = await run('nrhp', 'zz')
    // The house has a street and a parking spot by it, so it would have been one more extra.
    expect(await rows("SELECT name FROM places WHERE name LIKE '%House%'")).toEqual([])
    expect(await rows("SELECT 1 FROM place_sources WHERE source_ref = '00000003'")).toEqual([])
    expect(said).toContain('1 listed places that are no old works were left out.')
    // The map gave the mill's number, so a name that says nothing of a mill is no bar.
    expect(await rows("SELECT p.name AS place, s.name FROM place_sources s JOIN places p ON p.id = s.place_id WHERE s.source_ref = '00000004'")).toEqual([{ place: 'Example Mill Ruins', name: 'Example Company Site' }])
  })

  it('leaves out a listing that was taken off the register, and one whose building is gone', TIME, async () => {
    await run('osm', 'zz')
    await run('nrhp', 'zz')
    // Both are old works by their names, so only their standing in the register keeps them out.
    expect(await rows("SELECT name FROM places WHERE name LIKE '%Depot%' OR name LIKE '%Bridge%'")).toEqual([])
    expect(await rows("SELECT 1 FROM place_sources WHERE source_ref IN ('00000005', '00000006')")).toEqual([])
  })

  it('makes a listing by a road an extra and never a pick, and leaves one with no parking a candidate', TIME, async () => {
    await askWikidata()
    const said = await run('nrhp', 'zz')
    const elevator = await place('Mockford Grain Elevator')
    expect(elevator).toMatchObject({ state: 'checked', access: 'view-only', access_source: 'osm', standout: 1, summary: 'Something odd.' })
    expect(await rows('SELECT kind, reach, walk_to_place_m FROM parking_spots WHERE place_id = ?', elevator.id)).toEqual([{ kind: 'street', reach: 'adjacent', walk_to_place_m: 40 }])
    expect(await rows(`SELECT p.name FROM places p WHERE ${EXTRA_SQL}`)).toEqual([{ name: 'Mockford Grain Elevator' }])
    expect(await rows(`SELECT p.name FROM places p WHERE ${PICKABLE_SQL} AND p.name LIKE 'Mockford%'`)).toEqual([])

    // The kiln is one place by its register number, though its two records are 400 m apart.
    expect(await sourcesOf('Sample Lime Kiln')).toMatchObject([{ source: 'nrhp', source_ref: '00000002', name: 'Kiln, Sample' }, { source: 'wikidata', source_ref: 'Q0002', name: 'Sample Lime Kiln' }])
    expect(await place('Sample Lime Kiln')).toMatchObject({ state: 'candidate', access: 'unknown', lat: 30.2 })
    expect(said).toContain('1 new, 1 already in the list')
    expect(said).toMatch(/nrhp +1 candidates, 1 checked/)
    expect(said).not.toMatch(NAMES)
  })

  it('keeps a place only the register knows a candidate, until the land gives it an access and the map its parking', TIME, async () => {
    const kiln = () => place('Kiln, Sample')
    const spots = async () => rows('SELECT kind, reach FROM parking_spots WHERE place_id = ?', (await kiln()).id)
    const pickable = () => rows(`SELECT p.name FROM places p WHERE ${PICKABLE_SQL} AND p.name = 'Kiln, Sample'`)
    // Wikidata was never asked, so its listing is all there is.
    await run('nrhp', 'zz')
    const { id, lat, lon, ...first } = (await kiln()) as { id: string; lat: number; lon: number }
    expect(await rows('SELECT source FROM place_sources WHERE place_id = ?', id)).toEqual([{ source: 'nrhp' }])
    expect(first).toMatchObject({ state: 'candidate', access: 'unknown' })
    expect(await spots()).toEqual([])

    // It turns out to stand on open land. Nobody knows where to park yet, so it stays as it is.
    const land = landPage([{ at: { lat, lon }, metres: 400, name: 'Sample Kiln Forest', kind: 'SRMA' }])
    keep(zzExtract(), land)
    await run('nrhp', 'zz')
    expect(await kiln()).toMatchObject({ id, state: 'candidate', access: 'walkable', access_source: 'padus' })
    expect(await pickable()).toEqual([])

    // Then the map has a lot by it, and a path.
    const by = (north: number, east: number) => at([north, east], { lat, lon })
    const [lot, path] = [
      { ref: 'node/-70', tags: { amenity: 'parking' }, shape: { type: 'point', at: by(60, 0) } },
      { ref: 'way/-71', tags: { highway: 'path' }, shape: { type: 'line', along: [by(60, 0), by(0, 0), by(-300, 0)] } },
    ] as const
    keep(zzExtract([...zzMap, lot, path]), land)
    await run('nrhp', 'zz')
    expect(await kiln()).toMatchObject({ id, state: 'checked', access: 'walkable', access_source: 'padus' })
    expect(await spots()).toMatchObject([{ kind: 'lot' }])
    expect(await pickable()).toEqual([{ name: 'Kiln, Sample' }])
    // The register itself never said whether anyone may enter, or where to park.
    expect(await rows("SELECT 1 FROM checks WHERE place_id = ? AND source = 'nrhp' AND fact <> 'location'", id)).toEqual([])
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
    // Finished, and its mark still says what it wrote today.
    const [done] = await rows<{ status: string; resume_at: string }>('SELECT status, resume_at FROM source_pulls')
    expect(done!.status).toBe('done')
    expect(done!.resume_at).toMatch(new RegExp(`^(node|way)/-\\d+ ${new Date().toISOString().slice(0, 10)} \\d+$`))
    // Every record was written once, and nothing the first run did was done again. The mill, which the
    // first run wrote, has two records on the map, and so two rows for each fact.
    const written = await rows<{ name: string; fact: string; n: number }>("SELECT p.name, c.fact, count(*) AS n FROM checks c JOIN places p ON p.id = c.place_id WHERE c.fact IN ('access', 'dogs', 'walk-m', 'isolated') GROUP BY p.id, c.fact")
    expect(written).toHaveLength(3 * 4)
    for (const { name, fact, n } of written) expect([name, fact, n]).toEqual([name, fact, name === 'Example Mill Ruins' ? 2 : 1])
    expect(await rows('SELECT 1 FROM places')).toHaveLength(3)
  })

  it('counts what a pull wrote on the day it finished, when it began on an earlier day', TIME, async () => {
    // The open map's pull began on an earlier day and was stopped there.
    await set('sources.rows_per_day', 300)
    expect(await run('osm', 'zz')).toContain('Stopped for the day')
    const today = new Date().toISOString().slice(0, 10)
    await withDb((db) => db.writeAll([{ sql: `UPDATE source_pulls SET started_at = ?, resume_at = replace(resume_at, ?, '2026-12-01')`, params: [EARLIER, today] } satisfies Write]))
    const written = async () => (await rows<{ rows_written: number }>("SELECT rows_written FROM source_pulls WHERE source = 'osm'"))[0]!.rows_written
    const earlier = await written()
    expect(await withDb((db) => writtenOn(db, today))).toBe(0)

    // Today it finishes, and what it wrote today is spent.
    await set('sources.rows_per_day', 5000)
    expect(await run('osm', 'zz')).toContain('Done.')
    const spent = (await written()) - earlier
    expect(spent).toBeGreaterThan(50)
    const counted = await withDb((db) => writtenOn(db, today))
    expect(counted).toBeGreaterThan(spent - 10)
    expect(counted).toBeLessThanOrEqual(spent)

    // So a limit with no room left for a place stops the next source that day, before it writes a row.
    await set('sources.rows_per_day', spent + 50)
    expect(await run('nrhp', 'zz')).toContain('used up')
    expect(await rows("SELECT 1 FROM source_pulls WHERE source = 'nrhp'")).toEqual([])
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
    await expect(pull.run(['osm', 'zz'], answer(() => Response.json({ error: { code: 400 } })).io)).rejects.toThrow('other than what was asked for')
    expect(readdirSync(join(checkout.privateDir, 'sources'))).toEqual(['nrhp-zz.ndjson', 'zz-latest.osm.pbf'])
    // A page that says there is more is followed by another, however few it holds.
    const pages = [landPage().replace('{', '{"exceededTransferLimit":true,'), landPage([])]
    await pull.run(['osm', 'zz'], answer(() => new Response(pages.shift())).io)
    expect(pages).toEqual([])
    expect(readFileSync(land, 'utf8')).toContain('Example State Forest')
    expect(asked.at(-1)).toMatchObject({ url: expect.stringMatching(/\/query$/), agent: expect.stringMatching(/^Shadowpaths\//), where: "State_Nm='ZZ' AND Category='Fee'" })
  })
})
