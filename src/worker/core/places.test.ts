// The place rules: how a fact is set, how a place moves between its states, and a merge.
import { beforeEach, describe, expect, it } from 'vitest'
import { fixtureId, placeId } from '../../../fixtures/sample-county/index.ts'
import { env, loadSample, rowsOf } from '../../../tests/worker/db.ts'
import {
  type PlaceDraft,
  type PlaceRow,
  PlaceRuleError,
  bringBack,
  changePlace,
  createPlace,
  describePlace,
  isolatedFromCards,
  lacksOf,
  loadPlace,
  mergePlaces,
  putSpot,
  recheckState,
  retire,
  setFact,
  tagPlace,
  writesOf,
} from './places.ts'
import { applyWrites } from './writes.ts'

const AT = '2026-12-20T10:00:00.000Z'
const LATER = '2026-12-24T10:00:00.000Z'
const POND = placeId('Testbury Quarry Pond')

beforeEach(() => loadSample())

async function placeRow(id: string): Promise<PlaceRow> {
  const [row] = await rowsOf<PlaceRow>('SELECT * FROM places WHERE id = ?', id)
  return row!
}
const checkCount = async (id: string) => (await rowsOf('SELECT id FROM checks WHERE place_id = ?', id)).length

/** Everything a place needs to be checked, but its location. */
function fill(draft: PlaceDraft): PlaceDraft {
  const by = { source: 'padus', checked_at: AT }
  let next = putSpot(draft, { lat: 30.5002, lon: -39.5002, kind: 'lot', reach: 'adjacent', walk_to_place_m: 30, ...by })
  next = setFact(next, { fact: 'access', value: 'walkable', ...by })
  next = setFact(next, { fact: 'dogs', value: 'unknown', ...by })
  return setFact(next, { fact: 'walk-m', value: 120, ...by })
}

describe('the moves between states', () => {
  it('goes from a bare name to a candidate to checked, and back when a spot is gone', async () => {
    const made = createPlace({ name: 'Test Footbridge', source: 'seed', at: AT })
    expect(made.place.state).toBe('unlocated')
    const id = made.place.id
    await applyWrites(env.DB, writesOf(made))

    await changePlace(env.DB, id, AT, (d) => setFact(d, { fact: 'location', value: { lat: 30.5, lon: -39.5 }, source: 'owner', checked_at: AT }))
    expect(await placeRow(id)).toMatchObject({ state: 'candidate', lat: 30.5, lon: -39.5 })

    const checked = await changePlace(env.DB, id, AT, fill)
    expect(lacksOf(checked!)).toEqual([])
    // The least walking a place holds is 200 metres.
    expect(await placeRow(id)).toMatchObject({ state: 'checked', walk_m: 200, access_source: 'padus' })

    const spot = checked!.spots[0]!.id
    await changePlace(env.DB, id, LATER, (d) => setFact(d, { fact: 'parking', spot_id: spot, value: 'gone', source: 'owner', checked_at: LATER }))
    expect((await placeRow(id)).state).toBe('candidate')
  })

  it.each([
    ['the location', (d: PlaceDraft) => ({ ...d, facts: new Map([...d.facts].filter(([fact]) => fact !== 'location')) }), 'location'],
    ['access', (d: PlaceDraft) => setFact(d, { fact: 'access', value: 'unknown', source: 'owner', checked_at: LATER }), 'access'],
    ['a way on foot', (d: PlaceDraft) => setFact(d, { fact: 'reach', spot_id: d.spots[0]!.id, value: 'unknown', source: 'owner', checked_at: LATER }), 'parking'],
  ] as const)('is not checked without %s', async (_name, spoil, lack) => {
    const pond = (await loadPlace(env.DB, POND))!
    const spoiled = spoil(pond)
    expect(lacksOf(spoiled)).toEqual([lack])
    expect(recheckState(spoiled, LATER).place.state).toBe('candidate')
  })

  it('retires a private place for good, and only the owner brings it back, as unknown', async () => {
    await changePlace(env.DB, POND, AT, (d) => setFact(d, { fact: 'access', value: 'private', source: 'osm', checked_at: AT }))
    expect(await placeRow(POND)).toMatchObject({ state: 'retired', retired_reason: 'private', access: 'private' })

    // A data set that says it is open changes nothing.
    await changePlace(env.DB, POND, LATER, (d) => setFact(d, { fact: 'access', value: 'walkable', source: 'padus', checked_at: LATER }))
    expect(await placeRow(POND)).toMatchObject({ state: 'retired', access: 'private' })

    await changePlace(env.DB, POND, LATER, (d) => bringBack(d, LATER))
    expect(await placeRow(POND)).toMatchObject({ state: 'candidate', retired_reason: null, access: 'unknown', access_source: 'owner' })
  })

  it('retires on never again and on gone, keeps the first reason, and comes back by the owner alone', async () => {
    await changePlace(env.DB, POND, AT, [(d) => retire(d, 'never-again', { source: 'card', checked_at: AT }), (d) => retire(d, 'gone', { source: 'owner', checked_at: AT })])
    expect(await placeRow(POND)).toMatchObject({ state: 'retired', retired_reason: 'never-again' })
    await changePlace(env.DB, POND, LATER, (d) => bringBack(d, LATER))
    expect(await placeRow(POND)).toMatchObject({ state: 'checked', retired_reason: null })
    await changePlace(env.DB, POND, LATER, (d) => retire(d, 'gone', { source: 'owner', checked_at: LATER }))
    expect(await placeRow(POND)).toMatchObject({ state: 'retired', retired_reason: 'gone' })
  })

  it('leaves a row for a retirement, with the walk it came from, and for bringing the place back', async () => {
    const card = { source: 'card', checked_at: AT, evidence_note: fixtureId('walk', 1) }
    await changePlace(env.DB, POND, AT, (d) => retire(d, 'never-again', card))
    await changePlace(env.DB, POND, LATER, (d) => bringBack(d, LATER))
    expect(await rowsOf("SELECT value, source, evidence_note, checked_at FROM checks WHERE place_id = ? AND fact = 'state' ORDER BY checked_at", POND)).toEqual([
      { value: 'retired', ...card },
      { value: 'checked', source: 'owner', evidence_note: 'brought back by the owner', checked_at: LATER },
    ])
  })

  it('asks for the way on foot again when the pin moves, but not when it is nudged', async () => {
    const { lat, lon } = await placeRow(POND)
    const moveTo = (metres: number) => changePlace(env.DB, POND, LATER, (d) => setFact(d, { fact: 'location', value: { lat: lat! + metres / 111_195, lon: lon! }, source: 'owner', checked_at: LATER }))
    expect((await moveTo(140))?.place.state).toBe('checked')
    // Back past the old point: 300 metres from where the pin is now.
    const moved = await moveTo(-160)
    expect(moved?.place.state).toBe('candidate')
    expect(moved?.spots.map((spot) => [spot.reach, spot.walk_to_place_m])).toEqual(moved?.spots.map(() => ['unknown', null]))
    expect(await rowsOf("SELECT parking_spot_id, value, source FROM checks WHERE place_id = ? AND fact = 'reach' AND checked_at = ?", POND, LATER)).toEqual(
      moved?.spots.map((spot) => ({ parking_spot_id: spot.id, value: 'unknown', source: 'owner' })),
    )
  })

  it('takes a name with no place from the seed and the owner alone, and never a place with no name', () => {
    expect(() => createPlace({ name: 'Test Footbridge', source: 'dig', at: AT })).toThrow(PlaceRuleError)
    expect(() => createPlace({ name: '  ', source: 'owner', at: AT })).toThrow(PlaceRuleError)
  })
})

describe('setting a fact', () => {
  it('always adds a checks row with its source, its day and its evidence', async () => {
    const before = await checkCount(POND)
    await changePlace(env.DB, POND, AT, (d) => setFact(d, { fact: 'dogs', value: 'allowed', note: 'on a lead', source: 'zz-parks', checked_at: AT, evidence_url: 'https://example.com/rule', evidence_note: 'The rule for county parks.' }))
    expect(await checkCount(POND)).toBe(before + 1)
    const [row] = await rowsOf(`SELECT fact, value, source, evidence_url, evidence_note, checked_at FROM checks WHERE place_id = ? AND checked_at = ?`, POND, AT)
    expect(row).toEqual({ fact: 'dogs', value: 'allowed', source: 'zz-parks', evidence_url: 'https://example.com/rule', evidence_note: 'The rule for county parks.', checked_at: AT })
    expect(await placeRow(POND)).toMatchObject({ dogs: 'allowed', dogs_note: 'on a lead', dogs_source: 'zz-parks' })
  })

  it('never lets a data set write over the owner or a card, and keeps what it said', async () => {
    for (const source of ['owner', 'card']) {
      await loadSample()
      await changePlace(env.DB, POND, AT, (d) => setFact(d, { fact: 'access', value: 'unknown', source, checked_at: AT }))
      const before = await checkCount(POND)
      await changePlace(env.DB, POND, LATER, (d) => setFact(d, { fact: 'access', value: 'walkable', source: 'padus', checked_at: LATER }))
      expect(await placeRow(POND), source).toMatchObject({ access: 'unknown', access_source: source, state: 'candidate' })
      expect(await checkCount(POND), source).toBe(before + 1)
    }
  })

  it('keeps the owner’s pin, words and parking spot from a data set', async () => {
    const spot = fixtureId('spot', 2, 1)
    await changePlace(env.DB, POND, AT, [
      (d) => setFact(d, { fact: 'location', value: { lat: 30.33, lon: -39.75 }, source: 'owner', checked_at: AT }),
      (d) => describePlace(d, { name: 'Testbury Pond', summary: 'Mine.' }, { source: 'owner', at: AT }),
      (d) => setFact(d, { fact: 'reach', spot_id: spot, value: 'confirmed', source: 'owner', checked_at: AT }),
    ])
    const draft = await changePlace(env.DB, POND, LATER, [
      (d) => setFact(d, { fact: 'location', value: { lat: 30.4, lon: -39.7 }, source: 'osm', checked_at: LATER }),
      (d) => describePlace(d, { name: 'Pond', summary: 'A pond.' }, { source: 'osm', at: LATER }),
      (d) => setFact(d, { fact: 'reach', spot_id: spot, value: 'unknown', source: 'osm', checked_at: LATER }),
    ])
    expect(draft!.place).toMatchObject({ lat: 30.33, lon: -39.75, name: 'Testbury Pond', summary: 'Mine.', state: 'checked' })
    expect(draft!.spots[0]).toMatchObject({ reach: 'confirmed' })
  })

  it('takes a second look at one source’s parking spot as the same spot', async () => {
    const again = { lat: 30.3296, lon: -39.746, kind: 'street', reach: 'routed', walk_to_place_m: 95.4, source: 'osm', source_ref: 'fixture-2-1', checked_at: LATER } as const
    const draft = await changePlace(env.DB, POND, LATER, (d) => putSpot(d, again))
    expect(draft!.spots).toHaveLength(1)
    expect(draft!.spots[0]).toMatchObject({ id: fixtureId('spot', 2, 1), kind: 'street', reach: 'routed', walk_to_place_m: 95, checked_at: LATER })
  })

  it('drops a tag that is not in the list', async () => {
    const pond = (await loadPlace(env.DB, POND))!
    const { draft, dropped } = tagPlace(pond, ['ruins', 'no-such-tag', 'ruins'], { source: 'osm', at: AT, known: new Set(['ruins', 'water']) })
    expect(dropped).toBe(1)
    await applyWrites(env.DB, writesOf(draft))
    expect((await rowsOf<{ tag_slug: string }>('SELECT tag_slug FROM place_tags WHERE place_id = ? ORDER BY tag_slug', POND)).map((t) => t.tag_slug)).toEqual(['industrial', 'ruins', 'water'])
  })
})

describe('merging a duplicate', () => {
  const RAIL_BED = placeId('Sample County Rail Bed')

  it('moves its walks and its sources, and leaves it pointing at the place it is', async () => {
    const [walks] = await rowsOf<{ n: number }>('SELECT count(*) AS n FROM walks WHERE place_id = ?', RAIL_BED)
    expect(walks!.n).toBe(2)
    const merged = await mergePlaces(env.DB, RAIL_BED, POND, AT)
    expect(merged!.into.place).toMatchObject({ id: POND, state: 'checked', isolated_cards: 'yes' })
    expect(await placeRow(RAIL_BED)).toMatchObject({ state: 'retired', retired_reason: 'duplicate', merged_into_id: POND })
    expect(await rowsOf('SELECT id FROM walks WHERE place_id = ?', RAIL_BED)).toEqual([])
    expect(await rowsOf('SELECT id FROM walks WHERE place_id = ?', POND)).toHaveLength(2)
    expect(await rowsOf('SELECT source FROM place_sources WHERE place_id = ?', RAIL_BED)).toEqual([])
    // What was merged into the first before now points at the last.
    await mergePlaces(env.DB, POND, placeId('Demo Kiln Row'), LATER)
    expect(await placeRow(RAIL_BED)).toMatchObject({ merged_into_id: placeId('Demo Kiln Row') })
  })

  it('refuses a place into itself, a retired one, and one with a location into one without', async () => {
    await expect(mergePlaces(env.DB, POND, POND, AT)).rejects.toThrow(PlaceRuleError)
    await expect(mergePlaces(env.DB, placeId('Demo Drive-In'), POND, AT)).rejects.toThrow(PlaceRuleError)
    await expect(mergePlaces(env.DB, POND, placeId('Mock Schoolhouse'), AT)).rejects.toThrow(PlaceRuleError)
    expect(await mergePlaces(env.DB, 'no-such-place', POND, AT)).toBeNull()
  })
})

describe('isolated, from the cards', () => {
  const card = (day: string, people: 'empty' | 'a-few' | 'crowded') => ({ people, walked_on: day, created_at: `${day}T20:00:00.000Z` })

  it('reads the last three cards, and one crowded in two is no', () => {
    expect(isolatedFromCards([])).toBeNull()
    expect(isolatedFromCards([card('2026-06-01', 'empty')])).toBe('yes')
    expect(isolatedFromCards([card('2026-06-01', 'empty'), card('2026-06-02', 'crowded')])).toBe('no')
    expect(isolatedFromCards([card('2026-06-01', 'crowded'), card('2026-06-02', 'crowded'), card('2026-06-03', 'a-few'), card('2026-06-04', 'empty')])).toBe('yes')
  })
})
