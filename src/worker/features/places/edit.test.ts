import { beforeEach, describe, expect, it } from 'vitest'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { PlaceCounts, PlaceSearchAnswer, PlaceView } from '../../../shared/contracts/places.ts'
import { changePlace, putSpot, setFact } from '../../core/places.ts'

const AT = '2026-12-30T09:00:00.000Z'
/** A point of Sample County with nothing near it. */
const POINT = { lat: 30.91, lon: -39.07 }

const send = (method: string, path: string, json?: unknown) => call(`/api/v1/places${path}`, { method, json: json ?? {} })
async function done(method: string, path: string, json?: unknown): Promise<PlaceView> {
  const response = await send(method, path, json)
  expect(response.status).toBe(200)
  return PlaceView.parse(await response.json())
}
const checksOf = (id: string) => rowsOf<{ fact: string; value: string; source: string }>(`SELECT fact, value, source FROM checks WHERE place_id = '${id}' ORDER BY rowid`)

beforeEach(() => loadSample({ home: true }))

describe('a place the owner adds', () => {
  it('is a candidate with a pin, has no location without one, and is not added twice', async () => {
    const pinned = await done('POST', '', { name: '  Demo Signal Box ', point: POINT })
    expect(pinned).toMatchObject({ name: 'Demo Signal Box', state: 'candidate', source: 'owner', pickable: false, evidence: { location: { source: 'owner' } } })
    expect(await done('POST', '', { name: 'Mock Water Tower' })).toMatchObject({ state: 'unlocated', source: 'owner', pickable: false })
    expect((await send('POST', '', { name: 'The Demo Signal-Box', point: POINT })).status).toBe(409)
    expect((await send('POST', '', { name: '   ' })).status).toBe(400)
  })

  it('can be picked once the owner has settled all five points, and not before', async () => {
    const { id } = await done('POST', '', { name: 'Demo Signal Box', point: POINT })
    const tagged = await done('PATCH', `/${id}`, { walk_m: 1600, dogs: { value: 'allowed', note: 'on a lead' }, access: { value: 'walkable', note: 'A sign says so.' }, tags: ['ruins'], summary: 'A brick box by the line.', standout: true })
    expect(tagged).toMatchObject({ state: 'candidate', lacks: ['parking'], pickable: false, dogs_note: 'on a lead', walk_m: 1600, standout: true, tags: [{ slug: 'ruins' }], evidence: { access: { source: 'owner', evidence_note: 'A sign says so.' } } })

    const added = await done('POST', `/${id}/parking-spots`, { ...POINT, lat: 30.9105, kind: 'pull-off', note: 'Room for one.' })
    expect(added).toMatchObject({ state: 'checked', lacks: [], pickable: true, spots: [{ reach: 'confirmed', counts: true, shown: true, said_by: 'owner' }] })

    const spot = added.spots[0]!.id
    expect(await done('PATCH', `/${id}/parking-spots/${spot}`, { state: 'gone' })).toMatchObject({ state: 'candidate', lacks: ['parking'], pickable: false })
    const back = await done('PATCH', `/${id}/parking-spots/${spot}`, { state: 'works', preferred: true, way_in: { ...POINT, note: 'The gap in the hedge.' } })
    expect(back).toMatchObject({ state: 'checked', pickable: true, spots: [{ preferred: true, reach: 'confirmed', entrance_note: 'The gap in the hedge.' }] })
    expect((await checksOf(id)).every((row) => row.source === 'owner')).toBe(true)
  })
})

describe("the owner's word on a place of the list", () => {
  it('confirms a spot nobody was sure of, which makes the place checked', async () => {
    const [row] = await rowsOf<{ id: string; spot: string }>(
      `SELECT p.id, s.id AS spot FROM places p JOIN parking_spots s ON s.place_id = p.id
        WHERE p.state = 'candidate' AND s.reach = 'unknown' AND s.state = 'ok' AND p.access = 'walkable' AND p.walk_m IS NOT NULL AND p.dogs_checked_at IS NOT NULL`,
    )
    expect(row).toBeDefined()
    const place = await done('PATCH', `/${row!.id}/parking-spots/${row!.spot}`, { state: 'works' })
    expect(place).toMatchObject({ state: 'checked', lacks: [] })
    expect(place.spots.find((spot) => spot.id === row!.spot)).toMatchObject({ reach: 'confirmed', counts: true, said_by: 'owner' })
  })

  it('is not written over by a data set that says otherwise later', async () => {
    const id = placeId('Example Mill Ruins')
    await done('PATCH', `/${id}`, { dogs: { value: 'banned', note: 'A new sign.' }, walk_m: 800 })
    await changePlace(env.DB, id, AT, [
      (draft) => setFact(draft, { fact: 'dogs', value: 'allowed', source: 'zz-parks', checked_at: '2027-02-01T00:00:00.000Z' }),
      (draft) => setFact(draft, { fact: 'walk-m', value: 5000, source: 'osm', checked_at: '2027-02-01T00:00:00.000Z' }),
    ])
    expect(PlaceView.parse(await (await call(`/api/v1/places/${id}`)).json())).toMatchObject({ dogs: 'banned', dogs_note: 'A new sign.', walk_m: 800, pickable: false })
  })

  it('keeps the way in when the data set the spot came from is read again', async () => {
    const id = placeId('Example Mill Ruins')
    const fromMap = { lat: 30.5629, lon: -39.4128, kind: 'lot', reach: 'routed', walk_to_place_m: 90, source: 'osm', source_ref: 'way/90' } as const
    await changePlace(env.DB, id, AT, (draft) => putSpot(draft, { ...fromMap, checked_at: AT }))
    const [spot] = await rowsOf<{ id: string }>(`SELECT id FROM parking_spots WHERE place_id = '${id}' AND source_ref = 'way/90'`)
    const wayIn = { lat: 30.5631, lon: -39.4124, note: 'The gap in the hedge.' }
    await done('PATCH', `/${id}/parking-spots/${spot!.id}`, { way_in: wayIn })
    await changePlace(env.DB, id, AT, (draft) => putSpot(draft, { ...fromMap, checked_at: '2027-02-01T00:00:00.000Z' }))
    const place = PlaceView.parse(await (await call(`/api/v1/places/${id}`)).json())
    expect(place.spots.find((one) => one.id === spot!.id)).toMatchObject({ reach: 'confirmed', counts: true, entrance_lat: wayIn.lat, entrance_lon: wayIn.lon, entrance_note: wayIn.note })
  })

  it('takes a place off the picks when its pin moves away from its parking', async () => {
    const id = placeId('Example Mill Ruins')
    const near = await done('PATCH', `/${id}`, { point: { lat: 30.5635, lon: -39.4121 } })
    expect(near).toMatchObject({ state: 'checked', pickable: true })
    const far = await done('PATCH', `/${id}`, { point: POINT })
    expect(far).toMatchObject({ state: 'candidate', lacks: ['parking'], pickable: false })
    expect(far.spots.every((spot) => spot.reach === 'unknown' && !spot.counts)).toBe(true)
  })

  it('retires a private place for good: no pull, no card and no edit brings it back', async () => {
    const id = placeId('Example Mill Ruins')
    expect(await done('PATCH', `/${id}`, { access: { value: 'private', note: 'Posted at the gate.' } })).toMatchObject({ state: 'retired', retired_reason: 'private', pickable: false })
    for (const source of ['padus', 'card']) await changePlace(env.DB, id, AT, (draft) => setFact(draft, { fact: 'access', value: 'walkable', source, checked_at: '2027-02-01T00:00:00.000Z' }))
    expect((await rowsOf<{ state: string }>(`SELECT state FROM places WHERE id = '${id}'`))[0]).toEqual({ state: 'retired' })
    expect((await send('PATCH', `/${id}`, { access: { value: 'walkable', note: 'No.' } })).status).toBe(409)
    // The owner's own undo leaves the access open, so it is still never a pick.
    expect(await done('POST', `/${id}/bring-back`)).toMatchObject({ state: 'candidate', access: 'unknown', lacks: ['access'], pickable: false })
  })

  it('refuses a tag with no row, a spot of another place, and a pin for a spot with no place', async () => {
    const id = placeId('Example Mill Ruins')
    expect((await send('PATCH', `/${id}`, { tags: ['ruins', 'no-such-tag'] })).status).toBe(400)
    expect((await send('PATCH', `/${id}/parking-spots/${placeId('Demo Kiln Row')}`, { state: 'works' })).status).toBe(404)
    expect((await send('POST', `/${placeId('Mock Schoolhouse')}/parking-spots`, { ...POINT, kind: 'lot' })).status).toBe(409)
  })
})

describe('a pin beside a place of the same name', () => {
  const pinned = (id: string, more = {}) => send('PATCH', `/${id}`, { point: { ...POINT, lat: 30.9104 }, ...more })

  it('is refused, so what is private or in the list already does not come back as a new one', async () => {
    const { id: first } = await done('POST', '', { name: 'Demo Signal Box', point: POINT })
    const { id: second } = await done('POST', '', { name: 'The Demo Signal-Box' })
    expect((await pinned(second)).status).toBe(409)
    await done('PATCH', `/${first}`, { access: { value: 'private', note: 'Posted at the gate.' } })
    expect((await pinned(second)).status).toBe(409)
    expect(await rowsOf(`SELECT state, lat FROM places WHERE id = '${second}'`)).toEqual([{ state: 'unlocated', lat: null }])
    // It goes by the name the same change gives it.
    expect((await pinned(second, { name: 'Mock Water Tower' })).status).toBe(200)
  })

  it('is taken when that place was merged into this one', async () => {
    const { id: kept } = await done('POST', '', { name: 'Demo Signal Box', point: POINT })
    const { id: other } = await done('POST', '', { name: 'Demo Signal Box' })
    await done('PATCH', `/${other}`, { point: { ...POINT, lat: 30.95 } })
    await done('POST', `/${other}/retire`, { reason: 'duplicate', into: kept })
    expect((await send('PATCH', `/${kept}`, { point: { ...POINT, lat: 30.95 } })).status).toBe(200)
  })
})

describe('two places that may be one', () => {
  it('are listed, and a merge moves the walks and the sources', async () => {
    const [row, bank] = [placeId('Demo Kiln Row'), placeId('Sample Lime Bank')]
    const doubles = PlaceSearchAnswer.parse(await (await send('POST', '/search', { doubles: true })).json())
    expect(doubles.places.map((place) => place.id).sort()).toEqual([row, bank].sort())
    expect(PlaceCounts.parse(await (await call('/api/v1/places/counts')).json()).doubles).toBe(2)
    expect(PlaceView.parse(await (await call(`/api/v1/places/${bank}`)).json()).near).toMatchObject([{ id: row }])

    await env.DB.prepare(`UPDATE walks SET place_id = ? WHERE id = (SELECT id FROM walks ORDER BY id LIMIT 1)`).bind(bank).run()
    const before = await rowsOf<{ n: number }>(`SELECT count(*) AS n FROM place_sources WHERE place_id = '${bank}'`)
    expect(await done('POST', `/${bank}/retire`, { reason: 'duplicate', into: row })).toMatchObject({ state: 'retired', retired_reason: 'duplicate', merged_into: { id: row }, walks: [], sources: [] })
    const kept = PlaceView.parse(await (await call(`/api/v1/places/${row}`)).json())
    expect(kept.walks.length).toBeGreaterThan(0)
    expect(before[0]!.n).toBeGreaterThan(0)
    expect(kept.sources.length).toBeGreaterThan(before[0]!.n)
    expect(kept.near).toEqual([])
    expect((await send('POST', `/${row}/retire`, { reason: 'duplicate', into: row })).status).toBe(409)
  })

  it('stay gone once retired, until the owner brings one back', async () => {
    const id = placeId('Sample Lime Bank')
    expect(await done('POST', `/${id}/retire`, { reason: 'gone' })).toMatchObject({ state: 'retired', retired_reason: 'gone' })
    expect((await done('POST', `/${id}/bring-back`)).state).not.toBe('retired')
  })
})
