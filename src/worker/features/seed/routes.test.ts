import { beforeEach, describe, expect, it } from 'vitest'
import { fixtureId, placeId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { SeedMatchesAnswer, type SeedPlace, SeedPlacesAnswer, WalksWithoutPlaceAnswer, isSettled } from '../../../shared/contracts/seed.ts'
import { foldName, likeNames } from '../../core/duplicates.ts'
import { changePlace, createPlace, retire, writesOf } from '../../core/places.ts'
import { applyWrites, insertRow } from '../../core/writes.ts'
import { FILLER, foldSql } from './review.ts'

const AT = '2026-12-02T12:00:00.000Z'
const BRIDGE = placeId('Sample Timber Bridge')
const SCHOOL = placeId('Mock Schoolhouse')
const QUARRY = placeId('Testbury Quarry Pond')
const MEMO_WALK = fixtureId('walk', 100)

const list = async () => SeedPlacesAnswer.parse(await (await call('/api/v1/seed/places')).json()).places
const recordOf = async (id: string) => (await list()).find((seed) => seed.place.id === id)!
const send = (method: string, path: string, json: unknown) => call(`/api/v1/seed${path}`, { method, json })
const answered = async (response: Response): Promise<SeedPlace[]> => {
  expect(response.status).toBe(200)
  return SeedPlacesAnswer.parse(await response.json()).places
}
const walksOf = (id: string) => rowsOf('SELECT w.origin, w.walked_on, w.memo, c.rating, c.parking, c.note FROM walks w LEFT JOIN cards c ON c.walk_id = w.id WHERE w.place_id = ? ORDER BY w.origin, w.id', id)
const placeRow = async (id: string) => (await rowsOf('SELECT state, retired_reason, merged_into_id FROM places WHERE id = ?', id))[0]

/** A place on the map with the same name as the schoolhouse, spelled another way. */
async function twinOfTheSchool(name = 'The Mock Schoolhouse!'): Promise<string> {
  const draft = createPlace({ name, source: 'osm', source_ref: 'node/77', at_point: { lat: 30.61, lon: -39.52 }, at: AT })
  await applyWrites(env.DB, writesOf(draft))
  return draft.place.id
}

beforeEach(() => loadSample({ home: true }))

describe('the tick', () => {
  it('makes one seed walk with no day, however often it is sent, and an untick takes it away', async () => {
    expect(await recordOf(SCHOOL)).toMatchObject({ tick: null, logged: 0, matches: 0 })
    await send('PUT', `/places/${SCHOOL}/walked`, { walked: true })
    const [after] = await answered(await send('PUT', `/places/${SCHOOL}/walked`, { walked: true }))
    expect(after).toMatchObject({ tick: { walked_on: null, rating: null }, matches: null })
    expect(await walksOf(SCHOOL)).toEqual([{ origin: 'seed', walked_on: null, memo: null, rating: null, parking: null, note: null }])

    await send('PUT', `/places/${SCHOOL}/walked`, { walked: false })
    expect(await walksOf(SCHOOL)).toEqual([])
  })

  it('never touches a walk logged in the app', async () => {
    await applyWrites(env.DB, [insertRow('walks', { id: fixtureId('walk', 900), place_id: BRIDGE, walked_on: '2026-11-01', origin: 'log', created_at: AT })])
    const [after] = await answered(await send('PUT', `/places/${BRIDGE}/walked`, { walked: false }))
    expect(after).toMatchObject({ tick: null, logged: 1 })
    expect(await walksOf(BRIDGE)).toEqual([{ origin: 'log', walked_on: '2026-11-01', memo: null, rating: null, parking: null, note: null }])
  })

  it('keeps a rating as a card with the rating alone, and never again retires the place until it is changed', async () => {
    await send('PUT', `/places/${SCHOOL}/walked`, { walked: true, rating: 'fine' })
    expect(await walksOf(SCHOOL)).toEqual([{ origin: 'seed', walked_on: null, memo: null, rating: 'fine', parking: null, note: null }])
    // A tick with no rating leaves the one that is there.
    const [same] = await answered(await send('PUT', `/places/${SCHOOL}/walked`, { walked: true }))
    expect(same!.tick).toEqual({ walked_on: null, rating: 'fine' })

    await send('PUT', `/places/${SCHOOL}/walked`, { walked: true, rating: 'never-again' })
    expect(await placeRow(SCHOOL)).toMatchObject({ state: 'retired', retired_reason: 'never-again' })
    await send('PUT', `/places/${SCHOOL}/walked`, { walked: true, rating: 'loved' })
    expect(await placeRow(SCHOOL)).toMatchObject({ state: 'unlocated', retired_reason: null })
    expect(await walksOf(SCHOOL)).toHaveLength(1)
    expect((await send('PUT', `/places/${SCHOOL}/walked`, { walked: true, rating: 'splendid' })).status).toBe(400)
  })

  it('takes only a place the seed brought', async () => {
    expect((await send('PUT', `/places/${placeId('Example Mill Ruins')}/walked`, { walked: true })).status).toBe(404)
  })
})

describe('a match', () => {
  it('moves the walks to the place on the map, which counts as walked, and retires the bare name', async () => {
    const twin = await twinOfTheSchool()
    await send('PUT', `/places/${SCHOOL}/walked`, { walked: true, rating: 'loved' })
    const before = await recordOf(SCHOOL)
    expect(before.matches).toBe(1)
    expect(isSettled(before)).toBe(false)
    const { matches } = SeedMatchesAnswer.parse(await (await call(`/api/v1/seed/places/${SCHOOL}/matches`)).json())
    expect(matches).toMatchObject([{ id: twin, walked: false, lat: 30.61 }])

    const total = (await list()).length
    const [after] = await answered(await send('POST', `/places/${SCHOOL}/accept-match`, { place_id: twin }))
    expect(after).toMatchObject({ name: 'Mock Schoolhouse', place: { id: twin, located: true }, tick: { rating: 'loved' } })
    expect(isSettled(after!)).toBe(true)
    expect(await list()).toHaveLength(total)
    expect(await placeRow(SCHOOL)).toEqual({ state: 'retired', retired_reason: 'duplicate', merged_into_id: twin })
    expect(await walksOf(twin)).toHaveLength(1)
    expect(await walksOf(SCHOOL)).toEqual([])
  })

  it('takes a never again along, so the place on the map stays out too', async () => {
    const twin = await twinOfTheSchool()
    await send('PUT', `/places/${SCHOOL}/walked`, { walked: true, rating: 'never-again' })
    expect((await recordOf(SCHOOL)).matches).toBe(1)
    await answered(await send('POST', `/places/${SCHOOL}/accept-match`, { place_id: twin }))
    expect(await placeRow(twin)).toMatchObject({ state: 'retired', retired_reason: 'never-again' })
    expect(await placeRow(SCHOOL)).toMatchObject({ retired_reason: 'duplicate', merged_into_id: twin })
  })

  it('that is refused is not offered again, and only a place that was offered can be accepted', async () => {
    const twin = await twinOfTheSchool()
    expect((await send('POST', `/places/${SCHOOL}/accept-match`, { place_id: QUARRY })).status).toBe(409)
    const [after] = await answered(await send('POST', `/places/${SCHOOL}/refuse-match`, { place_id: twin }))
    expect(after).toMatchObject({ matches: 0, place: { id: SCHOOL, state: 'unlocated' } })
    expect((await send('POST', `/places/${SCHOOL}/accept-match`, { place_id: twin })).status).toBe(409)
  })

  it('is found by the same names as the rule finds', async () => {
    const pairs = [
      ['The Old Mill at Demo', 'old mill, demo'],
      ["Sample's Point", 'Samples Point'],
      ['Café Ruins', 'Café Ruins'],
      ['Demo & Sons (Kiln)', 'demo sons kiln'],
      ['A Mill of the Example', 'Mill Example'],
      ['Mock Mill?', 'Mock Mill'],
      ['\u201cDemo\u201d Kiln [old] {east}\u2026', 'demo kiln old east'],
    ] as const
    for (const [a, b] of pairs) {
      expect(likeNames(a, b), a).toBe(true)
      expect((await rowsOf<{ same: number }>(`SELECT ${foldSql('?1')} = ${foldSql('?2')} AS same`, a, b))[0]?.same, a).toBe(1)
    }
    for (const word of FILLER) expect(foldName(`${word} mill`), word).toBe('mill')
  })
})

describe('a pin', () => {
  it('makes the place a candidate, with the owner behind its location, and calls nothing outside', async () => {
    const [after] = await answered(await send('PUT', `/places/${SCHOOL}/location`, { lat: 30.44, lon: -39.61 }))
    expect(after!.place).toMatchObject({ state: 'candidate', located: true })
    expect(await rowsOf(`SELECT source, value FROM checks WHERE place_id = ? AND fact = 'location'`, SCHOOL)).toEqual([{ source: 'owner', value: '30.44000,-39.61000' }])
    expect((await send('PUT', `/places/${SCHOOL}/location`, { lat: 30.44 })).status).toBe(400)
    // It has one now, with parking that may be known for it, so it is moved on the place's own page.
    expect((await send('PUT', `/places/${SCHOOL}/location`, { lat: 30.45, lon: -39.61 })).status).toBe(409)
  })

  it('is refused beside a place of the same name, one that is private too', async () => {
    const twin = await twinOfTheSchool()
    const beside = { lat: 30.6103, lon: -39.5201 }
    expect((await send('PUT', `/places/${SCHOOL}/location`, beside)).status).toBe(409)
    await changePlace(env.DB, twin, AT, (draft) => retire(draft, 'private', { source: 'owner', checked_at: AT }))
    expect((await send('PUT', `/places/${SCHOOL}/location`, beside)).status).toBe(409)
    expect(await placeRow(SCHOOL)).toMatchObject({ state: 'unlocated' })
  })
})

describe('a walk with no place', () => {
  it('shows under a place once it is tied to one, and can be taken off again', async () => {
    const walks = async () => WalksWithoutPlaceAnswer.parse(await (await call('/api/v1/seed/walks-without-place')).json()).walks
    expect(await walks()).toEqual([{ id: MEMO_WALK, memo: 'the walk along the old timber bridge', walked_on: null, rating: null }])
    expect((await send('PUT', `/walks/${MEMO_WALK}/place`, { place_id: SCHOOL })).status).toBe(200)
    expect(await walks()).toEqual([])
    expect(await recordOf(SCHOOL)).toMatchObject({ tick: { walked_on: null } })
    // An untick would lose its words, so it goes back to the walks with no place.
    await send('PUT', `/places/${SCHOOL}/walked`, { walked: false })
    expect(await walks()).toHaveLength(1)

    await send('PUT', `/walks/${MEMO_WALK}/place`, { place_id: SCHOOL })
    expect(WalksWithoutPlaceAnswer.parse(await (await send('PUT', `/walks/${MEMO_WALK}/place`, { place_id: null })).json()).walks).toHaveLength(1)
    expect((await send('PUT', `/walks/${MEMO_WALK}/place`, { place_id: placeId('Testbury Quarry') })).status).toBe(409)
  })

  it('takes its place off the list when it is rated never again, and gives it back when it leaves', async () => {
    const rate = (walk: string) => insertRow('cards', { walk_id: walk, rating: 'never-again', created_at: AT, updated_at: AT })
    await applyWrites(env.DB, [rate(MEMO_WALK)])
    const tie = async (place_id: string | null) => expect((await send('PUT', `/walks/${MEMO_WALK}/place`, { place_id })).status).toBe(200)
    const out = { state: 'retired', retired_reason: 'never-again' }
    const before = await placeRow(QUARRY)
    expect(before).toMatchObject({ state: 'checked' })

    await tie(QUARRY)
    await tie(QUARRY)
    expect(await placeRow(QUARRY)).toMatchObject(out)
    await tie(SCHOOL)
    expect(await placeRow(QUARRY)).toEqual(before)
    expect(await placeRow(SCHOOL)).toMatchObject(out)
    await tie(null)
    expect(await placeRow(SCHOOL)).toMatchObject({ state: 'unlocated', retired_reason: null })

    // Another walk there that says the same keeps the place out.
    await tie(SCHOOL)
    const other = fixtureId('walk', 900)
    await applyWrites(env.DB, [insertRow('walks', { id: other, place_id: SCHOOL, origin: 'log', walked_on: '2026-11-01', created_at: AT }), rate(other)])
    await tie(null)
    expect(await placeRow(SCHOOL)).toMatchObject(out)
  })
})
