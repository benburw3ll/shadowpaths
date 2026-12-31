// The nine checks (docs/adr/0006, decision 4), with the map, the land records and the drive times
// handed in. The model's word never makes a place walkable, a spot usable or dogs allowed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SET_DIG_READ, goodAssessment, setAssessments, setDigFinds } from '../../../../fixtures/digs/index.ts'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { emptyDatabase, env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import type { AssessPoint, Assessment } from '../../../shared/contracts/core.ts'
import type { DigFind } from '../../../shared/contracts/digs.ts'
import { newId } from '../../../shared/ids.ts'
import { PICKABLE_SQL } from '../../core/pickable.ts'
import type { RowOf } from '../../core/writes.ts'
import type { MapFeature } from '../../seams/map-data/index.ts'
import { type CheckDeps, type CheckInput, checkFinds, drivesToFinds, lookAtFinds } from './checks.ts'
import { SAMPLE_ASK, addDig, setSetting } from './testing.ts'

const RUINS = { slug: 'ruins', label: 'Ruins' }
const [PUMP_HOUSE, GLASS_WORKS, MILL, TOWER] = setDigFinds('Ruins') as [DigFind, DigFind, DigFind, DigFind]

beforeEach(async () => {
  await emptyDatabase()
  await loadSample({ home: true })
  await setSetting('sources.states', ['zz'])
})
afterEach(() => void vi.restoreAllMocks())

interface Faked {
  assess?: (points: readonly AssessPoint[]) => Assessment[]
  minutes?: number
  roads?: MapFeature[]
}

const fakes = ({ assess = setAssessments, minutes = 40, roads = [] }: Faked = {}) =>
  ({
    assess: vi.fn((_env: unknown, points: readonly AssessPoint[]) => Promise.resolve(assess(points))),
    drive: vi.fn((_env: unknown, _start: string, points: readonly { ref: string }[]) => Promise.resolve(points.map(({ ref }) => ({ ref, drive_min: minutes, drive_m: null, method: 'routed' as const })))),
    around: vi.fn(() => Promise.resolve(roads)),
  }) satisfies CheckDeps

async function check(finds: unknown[], faked: Faked = {}, more: Partial<CheckInput> = {}) {
  const deps = fakes(faked)
  const input: CheckInput = {
    dig_id: await addDig('checking'),
    ask: SAMPLE_ASK,
    region: { south: 30, west: -40, north: 31, east: -39, states: ['zz'] },
    kinds: [RUINS],
    finds: finds.map((raw) => ({ id: newId(), raw })),
    read: SET_DIG_READ,
    ...more,
  }
  const counts = await checkFinds(env, input, deps)
  const rows = await rowsOf<RowOf<'dig_finds'>>('SELECT * FROM dig_finds WHERE dig_id = ? ORDER BY id', input.dig_id)
  return { counts, rows, deps, input }
}

const placeOf = async (id: string | null | undefined) => (await rowsOf<RowOf<'places'>>('SELECT * FROM places WHERE id = ?', id ?? ''))[0]
const spotsOf = (id: string) => rowsOf<RowOf<'parking_spots'>>('SELECT * FROM parking_spots WHERE place_id = ? ORDER BY source', id)
const countPlaces = async () => (await rowsOf<{ n: number }>('SELECT count(*) AS n FROM places'))[0]!.n
const pickable = async (id: string) => (await rowsOf(`SELECT p.id FROM places p WHERE p.id = ? AND ${PICKABLE_SQL}`, id)).length === 1

describe('a dig over the invented region', () => {
  it('saves what passes, keeps what lacks something apart, and drops the rest', async () => {
    const before = await countPlaces()
    const { counts, rows, deps } = await check([PUMP_HOUSE, GLASS_WORKS, MILL, TOWER])
    expect(counts).toEqual({ checked: 1, candidate: 1, known: 1, dropped: 1 })
    expect(rows.map((row) => [row.name, row.outcome, row.reason])).toEqual([
      ['Placeholder Pump House', 'checked', 'fits'],
      ['Imaginary Glass Works', 'candidate', 'parking'],
      ['The Example Mill Ruins', 'known', null],
      ['Nowhere Signal Tower', 'dropped', 'no-evidence'],
    ])
    expect(await countPlaces()).toBe(before + 2)
    // The three that stand are looked at two at a time. The drives and the roads are one question each.
    expect([deps.assess, deps.drive, deps.around].map((asked) => asked.mock.calls.length)).toEqual([2, 1, 1])
  })

  it('keeps where every fact came from', async () => {
    const { rows } = await check([PUMP_HOUSE])
    const place = await placeOf(rows[0]?.place_id)
    expect(place).toMatchObject({ state: 'checked', source: 'dig', access: 'walkable', access_source: 'padus', dogs: 'allowed', dogs_source: 'zz-parks', walk_m: 4800, isolated_guess: 'yes' })
    expect(await pickable(place!.id)).toBe(true)
    const checks = await rowsOf<RowOf<'checks'>>('SELECT * FROM checks WHERE place_id = ?', place!.id)
    for (const fact of ['location', 'access', 'dogs', 'walk-m', 'isolated', 'parking']) expect(checks.map((row) => row.fact), fact).toContain(fact)
    const pages = await rowsOf<RowOf<'place_sources'>>('SELECT * FROM place_sources WHERE place_id = ? ORDER BY source_ref', place!.id)
    expect(pages.map((row) => [row.source, row.source_ref, row.url])).toEqual([
      ['dig', `${rows[0]!.id}#1`, PUMP_HOUSE.pages[0]!.url],
      ['dig', `${rows[0]!.id}#2`, PUMP_HOUSE.pages[1]!.url],
    ])
    expect(await rowsOf('SELECT tag_slug FROM place_tags WHERE place_id = ?', place!.id)).toEqual([{ tag_slug: 'ruins' }])
  })

  it('leaves a find with nowhere to park out of every pick', async () => {
    const { rows } = await check([GLASS_WORKS])
    expect((await placeOf(rows[0]?.place_id))?.state).toBe('candidate')
    expect(await pickable(rows[0]!.place_id!)).toBe(false)
  })

  it('saves nothing twice when it runs again', async () => {
    const { input } = await check([PUMP_HOUSE, GLASS_WORKS])
    const before = await countPlaces()
    expect(await checkFinds(env, input, fakes())).toEqual({ checked: 1, candidate: 1, known: 0, dropped: 0 })
    expect(await countPlaces()).toBe(before)
  })
})

describe('checks 1 to 4 drop a find, with the reason', () => {
  const dropped = async (find: unknown, faked?: Faked) => {
    const before = await countPlaces()
    const { rows } = await check([find], faked)
    expect(await countPlaces()).toBe(before)
    return [rows[0]?.outcome, rows[0]?.reason]
  }

  it('bad-shape', async () => {
    for (const find of [null, 'text', { name: 'Only a name' }, { ...PUMP_HOUSE, kind: 'Castles' }, { ...PUMP_HOUSE, lat: '30.6' }, { ...PUMP_HOUSE, pages: [] }, { ...PUMP_HOUSE, pages: [{ url: 'javascript:alert(1)', title: '' }] }]) {
      expect(await dropped(find)).toEqual(['dropped', 'bad-shape'])
    }
  })

  it('bad-shape for what is past the most a dig may return', async () => {
    await setSetting('ai.dig_max_finds', 1)
    const { rows } = await check([PUMP_HOUSE, GLASS_WORKS])
    expect(rows.map((row) => row.reason)).toEqual(['fits', 'bad-shape'])
  })

  it('no-evidence', async () => {
    expect(await dropped(TOWER)).toEqual(['dropped', 'no-evidence'])
  })

  it('no-location: outside the box, not on the map, or in a state that is off', async () => {
    const outside = { ...PUMP_HOUSE, lat: 31.5 } // box:allow, a point past the edge
    expect(await dropped(outside)).toEqual(['dropped', 'no-location'])
    expect(await dropped(PUMP_HOUSE, { assess: (points) => points.map((p) => goodAssessment(p, { resolves: false })) })).toEqual(['dropped', 'no-location'])
    expect(await dropped(PUMP_HOUSE, { assess: (points) => points.map((p) => goodAssessment(p, { state_key: null })) })).toEqual(['dropped', 'no-location'])
  })

  it('out-of-range', async () => {
    expect(await dropped(PUMP_HOUSE, { minutes: 121 })).toEqual(['dropped', 'out-of-range'])
  })

  it('not-checked, when the map does not answer', async () => {
    const silent = { assess: (points: readonly AssessPoint[]) => points.map((p) => goodAssessment(p, { checked: false })) }
    expect(await dropped(PUMP_HOUSE, silent)).toEqual(['dropped', 'not-checked'])
    // The job is told, so it can wait and ask again before it saves anything.
    const { input } = await check([])
    const finds = [{ id: newId(), raw: PUMP_HOUSE }]
    expect((await lookAtFinds(env, { ...input, finds }, fakes(silent))).unread).toBe(true)
    expect((await lookAtFinds(env, { ...input, finds }, fakes())).unread).toBe(false)
  })
})

it('asks the map once when only the drive times did not come', async () => {
  const { input } = await check([])
  const mine = { ...input, finds: [{ id: newId(), raw: PUMP_HOUSE }] }
  const deps = fakes()
  const { assessed } = await lookAtFinds(env, mine, deps)
  expect(await drivesToFinds(env, mine, assessed, { ...deps, drive: () => Promise.resolve(null) })).toMatchObject({ unread: true })
  expect(await drivesToFinds(env, mine, assessed, deps)).toMatchObject({ unread: false, minutes: [{ drive_min: 40 }] })
  expect([deps.assess, deps.around].map((asked) => asked.mock.calls.length)).toEqual([1, 1])
})

describe('check 5: a place the list already holds', () => {
  it('adds the pages to it, and no place', async () => {
    const before = await countPlaces()
    const { rows } = await check([MILL])
    expect(rows[0]).toMatchObject({ outcome: 'known', place_id: placeId('Example Mill Ruins') })
    expect(await countPlaces()).toBe(before)
    expect(await rowsOf('SELECT url FROM place_sources WHERE place_id = ? AND source = ?', placeId('Example Mill Ruins'), 'dig')).toEqual([{ url: MILL.pages[0]!.url }])
  })

  it('adds nothing to one that is retired', async () => {
    const gone = { ...MILL, name: 'Sample Silo Farm', lat: 30.43, lon: -39.77 }
    const { rows } = await check([gone])
    expect(rows[0]).toMatchObject({ outcome: 'known', place_id: placeId('Sample Silo Farm') })
    expect(await rowsOf('SELECT * FROM place_sources WHERE place_id = ? AND source = ?', placeId('Sample Silo Farm'), 'dig')).toEqual([])
    expect((await placeOf(placeId('Sample Silo Farm')))?.state).toBe('retired')
  })
})

describe('checks 6 to 8: a claim only makes a place more careful', () => {
  const bare = { assess: (points: readonly AssessPoint[]) => points.map((p) => goodAssessment(p, { spots: [], access: null, dogs: null, dogs_note: null, lacks: ['parking', 'access'] })) }
  const placed = async (find: DigFind, faked?: Faked) => {
    const { rows } = await check([find], faked)
    return { row: rows[0]!, place: (await placeOf(rows[0]?.place_id))! }
  }

  it('changes nothing with "walkable", "dogs allowed" or a parking spot', async () => {
    const { place } = await placed(PUMP_HOUSE, bare)
    expect(place).toMatchObject({ state: 'candidate', access: 'unknown', dogs: 'unknown' })
    // The spot is kept for the owner to confirm, and does not count.
    expect(await spotsOf(place.id)).toMatchObject([{ source: 'dig', kind: 'pull-off', reach: 'unknown', walk_to_place_m: null }])
    expect(await pickable(place.id)).toBe(false)
  })

  it('keeps no claimed spot without its page, of no kind, or on a motorway', async () => {
    const parking = PUMP_HOUSE.parking!
    const unread = await placed({ ...PUMP_HOUSE, parking: { ...parking, page: 'https://example.com/never-read' } }, bare)
    expect(await spotsOf(unread.place.id)).toEqual([])
    await emptyDatabase()
    await loadSample({ home: true })
    const no_kind = await placed({ ...PUMP_HOUSE, parking: { ...parking, kind: 'unknown' } }, bare)
    expect(await spotsOf(no_kind.place.id)).toEqual([])
    await emptyDatabase()
    await loadSample({ home: true })
    const road: MapFeature = { ref: 'way/1', tags: { highway: 'trunk' }, shape: { type: 'line', along: [{ lat: parking.lat, lon: parking.lon - 0.01 }, { lat: parking.lat, lon: parking.lon + 0.01 }] } }
    const on_trunk = await placed(PUMP_HOUSE, { ...bare, roads: [road] })
    expect(await spotsOf(on_trunk.place.id)).toEqual([])
  })

  it('keeps no claimed spot too far from the place to walk from', async () => {
    const parking = PUMP_HOUSE.parking!
    // About 900 m north of the place, then about 1,100 m, then most of a degree away.
    for (const [lat, kept] of [[PUMP_HOUSE.lat + 0.0081, 1], [PUMP_HOUSE.lat + 0.0099, 0], [30.05, 0]] as const) {
      await emptyDatabase()
      await loadSample({ home: true })
      const { place } = await placed({ ...PUMP_HOUSE, parking: { ...parking, lat, lon: PUMP_HOUSE.lon } }, bare)
      expect(await spotsOf(place.id), String(lat)).toHaveLength(kept)
    }
  })

  it('takes "private" with a page that was read, for good', async () => {
    const { row, place } = await placed({ ...PUMP_HOUSE, access_claim: 'private' })
    expect(row).toMatchObject({ outcome: 'dropped', reason: 'private' })
    expect(place).toMatchObject({ state: 'retired', retired_reason: 'private', access: 'private', access_source: 'dig' })
  })

  it('takes "view-only" and "dogs banned" with a page that was read, and never without one', async () => {
    const claims = { ...PUMP_HOUSE, access_claim: 'view-only', dogs_claim: 'banned' } as const
    const taken = await placed(claims)
    expect(taken.place).toMatchObject({ access: 'view-only', dogs: 'banned' })
    expect(taken.row.reason).toBeNull()
    await emptyDatabase()
    await loadSample({ home: true })
    const unread = await placed({ ...claims, access_page: 'https://example.com/never-read', dogs_page: null })
    expect(unread.place).toMatchObject({ access: 'walkable', dogs: 'allowed' })
  })
})

it('logs ids and counts, and no place, page or box', async () => {
  const lines: string[] = []
  for (const method of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(JSON.stringify(args)))
  await check([PUMP_HOUSE, GLASS_WORKS, MILL, TOWER])
  // Without the time of each line, whose seconds may read like a coordinate.
  const said = lines.join('\n').replace(/\d+:\d+:\d+\.\d+Z/g, '')
  expect(said).toContain('dig_checked')
  for (const secret of ['Pump House', 'Glass Works', 'Mill', 'Signal', 'example.com', 'south', '30.', '-39.']) expect(said, secret).not.toContain(secret)
})
