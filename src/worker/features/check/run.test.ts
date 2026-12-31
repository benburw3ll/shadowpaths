// The check in the Worker, over a database and the invented region's own map: what it writes, what it
// never writes over, and what it does when a service does not answer.
import { beforeEach, describe, expect, it } from 'vitest'
import { DOG_RULES_ZZ, landRound, sampleLand, sampleMap } from '../../../../fixtures/check/index.ts'
import { HERE, at, lot, path, ruins, square, way } from '../../../../fixtures/check/scene.ts'
import { PICKABLE_IDS, fixtureId, placeId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { emptyDatabase, env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import type { CheckResult } from '../../../shared/contracts/core.ts'
import { type PlaceDraft, changePlace, createPlace, putSpot, recheckState, setFact, writesOf } from '../../core/places.ts'
import { PICKABLE_SQL } from '../../core/pickable.ts'
import { applyWrites } from '../../core/writes.ts'
import { settingWrite } from '../../lib/settings.ts'
import { type FakeDriveTimeOptions, fakeDriveTime } from '../../seams/drive-time/fake.ts'
import { type FakeLand, fakeLandData } from '../../seams/land-data/fake.ts'
import { fakeMapData } from '../../seams/map-data/fake.ts'
import type { MapFeature } from '../../seams/map-data/types.ts'
import { DOG_RULES } from './dogs.ts'
import { assessPlaces, checkOnePlace } from './index.ts'
import { OSM_KINDS } from './kinds.ts'
import { type CheckParts, assessWith, checkWith } from './run.ts'

const NOW = '2026-12-20T15:00:00.000Z'

interface Fakes {
  map?: readonly MapFeature[]
  land?: readonly FakeLand[]
  foot?: FakeDriveTimeOptions
  mapDown?: boolean
  landDown?: boolean
}

function partsWith({ map = sampleMap(), land = sampleLand(), foot, mapDown, landDown }: Fakes = {}) {
  const waits: number[] = []
  const seams = { map: fakeMapData(map, { down: mapDown }), land: fakeLandData(land, { down: landDown }), foot: fakeDriveTime(foot) }
  const parts: CheckParts = {
    ...seams,
    pause: async (ms) => void waits.push(ms),
    settings: { states: ['zz'], parking_search_m: 800, parking_walk_max_m: 1000, view_only_max_m: 100 },
    kinds: OSM_KINDS,
    dogs: [...DOG_RULES, ...DOG_RULES_ZZ],
  }
  return { parts, waits, calls: () => ({ map: seams.map.calls.around, land: seams.land.calls.unitsAt, foot: seams.foot.calls.footRoute }), along: () => seams.land.calls.unitsAlong }
}

/** A place with nothing known but its point, as a pull or the owner first brings it. */
async function newPlace(name: string, point = HERE, source = 'osm', change: (draft: PlaceDraft) => PlaceDraft = (draft) => draft): Promise<string> {
  const draft = recheckState(change(createPlace({ name, source, source_ref: source === 'owner' ? null : 'node/-1', at_point: point, at: '2026-12-01T12:00:00.000Z' })), NOW)
  await applyWrites(env.DB, writesOf(draft))
  return draft.place.id
}
const placeRow = async (id: string) => (await rowsOf('SELECT * FROM places WHERE id = ?', id))[0]!
const spotRows = (id: string) => rowsOf('SELECT * FROM parking_spots WHERE place_id = ? ORDER BY reach, source_ref', id)

describe('checking one place', () => {
  beforeEach(emptyDatabase)

  it('works the example of the place model through: a mill, a pull-off on this side and a lot across the stream', async () => {
    const mill = await newPlace('Example Mill Ruins', { lat: 30.563, lon: -39.412 }, 'wikidata')
    const { parts, calls } = partsWith()
    expect(await checkWith(parts, env.DB, mill, NOW)).toEqual({ place_id: mill, state: 'checked', retired_reason: null, lacks: [], checked: true } satisfies CheckResult)

    expect(await placeRow(mill)).toMatchObject({ state: 'checked', access: 'walkable', access_source: 'padus', dogs: 'allowed', dogs_note: 'on a lead', land_kind: 'state-forest', walk_m: 1800, isolated_guess: 'yes', standout: 0 })
    const [routed, near] = await spotRows(mill)
    expect(routed).toMatchObject({ kind: 'pull-off', reach: 'routed', walk_to_place_m: 140, entrance_note: 'Through the gap.', state: 'ok', source: 'osm', checked_at: NOW })
    // Nearer as the crow flies, and across the stream: kept for the owner, and it does not count.
    expect(near).toMatchObject({ kind: 'lot', reach: 'unknown', walk_to_place_m: null })

    const facts = await rowsOf<{ fact: string; source: string; checked_at: string; evidence_note: string | null }>('SELECT DISTINCT fact, source, checked_at, evidence_note FROM checks WHERE place_id = ? AND checked_at = ?', mill, NOW)
    expect(new Set(facts.map(({ fact }) => fact))).toEqual(new Set(['location', 'parking', 'reach', 'access', 'dogs', 'walk-m', 'isolated']))
    expect(facts.every(({ source, evidence_note }) => source !== '' && evidence_note !== null)).toBe(true)
    // One row for each fact, and for each spot its two.
    const counts = await rowsOf<{ fact: string; n: number }>('SELECT fact, count(*) AS n FROM checks WHERE place_id = ? AND checked_at = ? GROUP BY fact', mill, NOW)
    expect(Object.fromEntries(counts.map(({ fact, n }) => [fact, n]))).toEqual({ location: 1, parking: 2, reach: 2, access: 1, dogs: 1, 'walk-m': 1, isolated: 1 })
    // One question to each service, and one walking check for the one spot that would count.
    expect(calls()).toMatchObject({ map: 1, foot: 1 })
  })

  it('stays a candidate, and says what it lacks, with no spot to walk from or nothing known of access', async () => {
    const id = await newPlace('Example Ruins')
    const none = await checkWith(partsWith({ map: [ruins()], land: [landRound(HERE, 500)] }).parts, env.DB, id, NOW)
    expect(none).toMatchObject({ state: 'candidate', lacks: ['parking'], checked: true })
    const shut = await checkWith(partsWith({ map: [ruins(), lot(10, [0, 50])], land: [] }).parts, env.DB, id, NOW)
    expect(shut).toMatchObject({ state: 'candidate', lacks: ['access'], checked: true })
  })

  it('retires a place found private, and never looks at it again', async () => {
    const id = await newPlace('Example Ruins')
    const { parts, calls } = partsWith({ map: [ruins({ access: 'private' }), lot(10, [0, 50])], land: [] })
    expect(await checkWith(parts, env.DB, id, NOW)).toMatchObject({ state: 'retired', retired_reason: 'private', checked: true })
    const open = partsWith({ map: [ruins(), lot(10, [0, 50])], land: [landRound(HERE, 500)] })
    expect(await checkWith(open.parts, env.DB, id, NOW)).toMatchObject({ state: 'retired', retired_reason: 'private', checked: false })
    expect([calls().map, open.calls().map]).toEqual([1, 0])
  })

  it('makes a listed mill beside a public road a standout to look at, and never a pick', async () => {
    const id = await newPlace('Example Ruins', HERE, 'nrhp')
    await checkWith(partsWith({ map: [ruins(), lot(10, [0, 50]), way(40, { highway: 'residential' }, [-600, 30], [600, 30])], land: [] }).parts, env.DB, id, NOW)
    expect(await placeRow(id)).toMatchObject({ state: 'checked', access: 'view-only', standout: 1 })
  })

  it('changes nothing when the map or the land does not answer, after asking the map once more', async () => {
    const id = await newPlace('Example Ruins')
    const before = await placeRow(id)
    const down = partsWith({ mapDown: true })
    expect(await checkWith(down.parts, env.DB, id, NOW)).toMatchObject({ state: 'candidate', checked: false })
    expect([down.waits, down.calls().map]).toEqual([[10_000], 2])
    expect(await checkWith(partsWith({ landDown: true }).parts, env.DB, id, NOW)).toMatchObject({ checked: false })
    expect(await placeRow(id)).toEqual(before)
    expect(await rowsOf('SELECT 1 FROM checks WHERE place_id = ? AND checked_at = ?', id, NOW)).toEqual([])
  })

  it('takes the walking service at its word when it says no, and the map at its word when it is down', async () => {
    const id = await newPlace('Example Ruins')
    const scene = { map: [ruins(), lot(10, [0, 300]), path(11, [0, 290], [0, 10])], land: [landRound(HERE, 100)] }
    const reach = async (foot: FakeDriveTimeOptions) => {
      await checkWith(partsWith({ ...scene, foot }).parts, env.DB, id, NOW)
      return (await spotRows(id)).map((spot) => [spot.reach, spot.walk_to_place_m])
    }
    expect(await reach({ onFoot: () => null })).toEqual([['unknown', null]])
    expect(await reach({ onFoot: () => ({ walk_m: 1400 }) })).toEqual([['unknown', null]])
    expect(await reach({ down: true })).toEqual([['routed', 300]])
    // It is never asked to find a way the map does not hold.
    const apart = partsWith({ ...scene, map: [ruins(), lot(10, [0, 300])] })
    await checkWith(apart.parts, env.DB, id, NOW)
    expect([apart.calls().foot, (await spotRows(id))[0]!.reach]).toEqual([0, 'unknown'])
  })

  it('counts a spot on the same unit of public land when only the land record draws the unit', async () => {
    const id = await newPlace('Example Ruins')
    const apart = { map: [ruins(), lot(10, [0, 300])] }
    expect(await checkWith(partsWith({ ...apart, land: [landRound(HERE, 200)] }).parts, env.DB, id, NOW)).toMatchObject({ lacks: ['parking'] })
    expect(await checkWith(partsWith({ ...apart, land: [landRound(HERE, 500)] }).parts, env.DB, id, NOW)).toMatchObject({ state: 'checked' })
    expect(await spotRows(id)).toMatchObject([{ reach: 'adjacent', walk_to_place_m: 300 }])
    // Two parts of one unit, a spot on the far one, and somebody's own land between them.
    const parts = partsWith({ ...apart, land: [landRound(HERE, 100), landRound(at([0, 300]), 100)] })
    expect(await checkWith(parts.parts, env.DB, id, NOW)).toMatchObject({ state: 'candidate', lacks: ['parking'] })
    expect(parts.along()).toBe(1)
    const cut = [...apart.map, way(30, { waterway: 'river' }, [-900, 150], [900, 150])]
    expect(await checkWith(partsWith({ map: cut, land: [landRound(HERE, 500)] }).parts, env.DB, id, NOW)).toMatchObject({ state: 'candidate', lacks: ['parking'] })
  })

  it("judges the seed's own spot, and leaves the owner's and a dig's alone", async () => {
    const [here, seed, owners, dug] = [HERE, at([0, 60]), at([0, 400]), at([0, 50])]
    const id = await newPlace('Example Ruins', here, 'seed', (draft) => {
      const spot = (source: string, where: typeof here, reach: 'unknown' | 'confirmed') => ({ ...where, kind: 'street' as const, reach, source, checked_at: NOW, note: `from ${source}` })
      return putSpot(putSpot(putSpot(draft, spot('seed', seed, 'unknown')), spot('owner', owners, 'confirmed')), spot('dig', dug, 'unknown'))
    })
    await checkWith(partsWith({ map: [ruins()], land: [landRound(HERE, 100)] }).parts, env.DB, id, NOW)
    const spots = await rowsOf('SELECT source, reach, note FROM parking_spots WHERE place_id = ? ORDER BY source', id)
    expect(spots).toEqual([
      { source: 'dig', reach: 'unknown', note: 'from dig' },
      { source: 'owner', reach: 'confirmed', note: 'from owner' },
      { source: 'seed', reach: 'adjacent', note: 'from seed' },
    ])
  })

  it('says a spot the map no longer has is not known, and says nothing of one too far to see', async () => {
    const id = await newPlace('Example Ruins')
    const land = [landRound(HERE, 1500)]
    const park = square(20, { leisure: 'park' }, [0, 0], 1500)
    await checkWith(partsWith({ map: [ruins(), park, lot(10, [0, 300]), lot(11, [0, 400])], land }).parts, env.DB, id, NOW)
    await applyWrites(env.DB, [{ sql: "UPDATE parking_spots SET lon = ? WHERE source_ref = 'node/-11'", params: [at([0, 1200]).lon] }])
    await checkWith(partsWith({ map: [ruins(), park], land }).parts, env.DB, id, NOW)
    expect(await rowsOf('SELECT source_ref, reach FROM parking_spots WHERE place_id = ? ORDER BY source_ref', id)).toEqual([
      { source_ref: 'node/-10', reach: 'unknown' },
      { source_ref: 'node/-11', reach: 'adjacent' },
    ])
  })

  it('never loosens what a dig read of a place, and lets the owner', async () => {
    const read = { source: 'dig', checked_at: NOW, evidence_url: 'https://example.com/digs/ruins' }
    const id = await newPlace('Example Ruins', HERE, 'dig', (draft) => setFact(setFact(draft, { fact: 'access', value: 'view-only', ...read }), { fact: 'dogs', value: 'banned', ...read }))
    // The map says dogs may come, and then says nothing of them.
    for (const mill of [ruins({ dog: 'yes' }), ruins()]) {
      await checkWith(partsWith({ map: [mill, lot(10, [0, 50])], land: [landRound(HERE, 500)] }).parts, env.DB, id, NOW)
      expect(await placeRow(id)).toMatchObject({ state: 'checked', access: 'view-only', access_source: 'dig', dogs: 'banned', dogs_source: 'dig' })
      expect(await rowsOf(`SELECT p.id FROM places p WHERE p.id = ? AND ${PICKABLE_SQL}`, id)).toEqual([])
    }
    // What the land's record and the map said is still there to read.
    expect(await rowsOf("SELECT DISTINCT value FROM checks WHERE place_id = ? AND fact IN ('access', 'dogs') AND source <> 'dig' ORDER BY value", id)).toEqual([{ value: 'allowed' }, { value: 'unknown' }, { value: 'walkable' }])

    const owner = { source: 'owner', checked_at: NOW }
    await changePlace(env.DB, id, NOW, [(draft) => setFact(draft, { fact: 'access', value: 'walkable', ...owner }), (draft) => setFact(draft, { fact: 'dogs', value: 'allowed', ...owner })])
    expect(await rowsOf(`SELECT p.id FROM places p WHERE p.id = ? AND ${PICKABLE_SQL}`, id)).toEqual([{ id }])
  })

  it("never writes over the owner's word", async () => {
    const id = await newPlace('Example Ruins')
    await changePlace(env.DB, id, NOW, [(draft) => setFact(draft, { fact: 'access', value: 'walkable', source: 'owner', checked_at: NOW }), (draft) => setFact(draft, { fact: 'dogs', value: 'allowed', source: 'owner', checked_at: NOW })])
    await checkWith(partsWith({ map: [ruins({ access: 'private', dog: 'no' }), lot(10, [0, 50])], land: [] }).parts, env.DB, id, NOW)
    expect(await placeRow(id)).toMatchObject({ state: 'checked', access: 'walkable', access_source: 'owner', dogs: 'allowed', dogs_source: 'owner' })
    // What the map said is still there to read.
    expect(await rowsOf("SELECT value FROM checks WHERE place_id = ? AND fact = 'access' AND source = 'osm'", id)).toEqual([{ value: 'private' }])
  })
})

describe('through the app', () => {
  beforeEach(() => loadSample())

  it('finds every pick of Sample County still a pick, from its own map', async () => {
    const results = await Promise.all(PICKABLE_IDS.map((id) => checkOnePlace(env, id)))
    expect(results.map((result) => [result?.state, result?.lacks])).toEqual(PICKABLE_IDS.map(() => ['checked', []]))
    expect(await rowsOf("SELECT id FROM places WHERE state = 'checked' AND dogs = 'banned' AND id IN (SELECT value FROM json_each(?))", JSON.stringify(PICKABLE_IDS))).toEqual([])
  })

  it('answers the route, and 404 for a place there is none of', async () => {
    const id = placeId('Example Mill Ruins')
    const response = await call(`/api/v1/check/places/${id}`, { method: 'POST' })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ place_id: id, state: 'checked', checked: true })
    expect(await rowsOf('SELECT reach, walk_to_place_m FROM parking_spots WHERE id = ?', fixtureId('spot', 1, 1))).toEqual([{ reach: 'routed', walk_to_place_m: 140 }])
    expect((await call(`/api/v1/check/places/${fixtureId('place', 999)}`, { method: 'POST' })).status).toBe(404)
  })
})

describe('assessing points that are not places yet', () => {
  const mill = { ref: 'a', name: 'Example Mill Ruins', kind: 'ruins', lat: 30.563, lon: -39.412 }
  const nowhere = { ref: 'b', name: 'Nothing Here', kind: 'ruins', lat: 30.05, lon: -39.95 }

  it('answers in order, with what each lacks, and writes nothing', async () => {
    await emptyDatabase()
    const { parts, calls } = partsWith()
    const [first, second] = await assessWith(parts, [mill, nowhere])
    expect(first).toMatchObject({ ref: 'a', checked: true, resolves: true, state_key: 'zz', access: { value: 'walkable', source: 'padus' }, dogs: { value: 'allowed' }, walk_m: { value: '1800' }, isolated_guess: 'yes', lacks: [] })
    expect(first!.spots.map(({ kind, reach }) => [kind, reach])).toEqual([
      ['pull-off', 'routed'],
      ['lot', 'unknown'],
    ])
    expect(second).toMatchObject({ ref: 'b', checked: true, resolves: false, spots: [], access: { value: 'unknown' }, lacks: ['location', 'parking', 'access'] })
    // One map query for both, one land query each, and a walking check for the one spot that may count.
    expect(calls()).toEqual({ map: 1, land: 2, foot: 1 })
    expect(await rowsOf('SELECT 1 FROM places UNION ALL SELECT 1 FROM checks')).toEqual([])
  })

  it('lacks a location in a state that is not on', async () => {
    await emptyDatabase()
    expect((await assessPlaces(env, [mill]))[0]).toMatchObject({ checked: true, resolves: true, state_key: null, lacks: ['location'] })
    await applyWrites(env.DB, [settingWrite('sources.states', ['zz'], NOW)])
    expect((await assessPlaces(env, [mill]))[0]).toMatchObject({ state_key: 'zz', lacks: [] })
  })

  it('is not checked, never fine, when a service does not answer', async () => {
    for (const fakes of [{ mapDown: true }, { landDown: true }]) {
      expect(await assessWith(partsWith(fakes).parts, [mill])).toMatchObject([{ ref: 'a', checked: false, resolves: false, access: null, lacks: ['location', 'parking', 'access', 'dogs', 'walk-m'] }])
    }
    expect(await assessPlaces(env, [])).toEqual([])
  })
})
