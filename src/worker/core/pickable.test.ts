// The pick rule (hard rules 5 and 6), against the database.
import { beforeEach, describe, expect, it } from 'vitest'
import { PICKABLE_IDS, fixtureId, placeId } from '../../../fixtures/sample-county/index.ts'
import { env, loadSample, rowsOf } from '../../../tests/worker/db.ts'
import { EXTRA_SQL, PICKABLE_SQL, SHOWN_SPOT_ID_SQL, USABLE_SPOT_SQL, WALKED_SQL, isUsableSpot } from './pickable.ts'

// Checked, walkable, dogs allowed, one spot that is ok with reach routed: the first case.
const ID = placeId('Fixture Tannery')
const idsWhere = async (condition: string) => (await rowsOf<{ id: string }>(`SELECT p.id FROM places p WHERE ${condition} ORDER BY p.id`)).map((row) => row.id)

beforeEach(() => loadSample())

describe('pickable', () => {
  const place = (set: string) => [`UPDATE places SET ${set} WHERE id = ?`]
  const spot = (set: string) => [`UPDATE parking_spots SET ${set} WHERE place_id = ?`]

  // The eight cases of docs/adr/0003, decision 10, each differing from the first in one thing.
  it.each([
    [true, 'the first case', []],
    [true, 'dogs unknown', place(`dogs = 'unknown'`)],
    [false, 'dogs banned', place(`dogs = 'banned'`)],
    [false, 'access view-only', place(`access = 'view-only', standout = 1`)],
    [false, 'access unknown', place(`access = 'unknown'`)],
    [false, 'access private', place(`access = 'private'`)],
    [false, 'no parking spot', ['DELETE FROM checks WHERE place_id = ?', 'DELETE FROM parking_spots WHERE place_id = ?']],
    [false, 'its only spot flagged', spot(`state = 'flagged'`)],
    [false, 'its only spot gone', spot(`state = 'gone'`)],
    [false, 'a reach that is unknown', spot(`reach = 'unknown', walk_to_place_m = NULL`)],
    [false, 'a candidate', place(`state = 'candidate'`)],
    [false, 'an unlocated place', place(`state = 'unlocated', lat = NULL, lon = NULL`)],
    [false, 'a retired place', place(`state = 'retired', retired_reason = 'gone'`)],
  ])('is %s for %s', async (expected, _name, changes) => {
    for (const sql of changes) await env.DB.prepare(sql).bind(ID).run()
    expect((await idsWhere(PICKABLE_SQL)).includes(ID)).toBe(expected)
  })

  it('finds the same places in Sample County as its list says', async () => {
    expect(await idsWhere(PICKABLE_SQL)).toEqual(PICKABLE_IDS)
    const walked = await idsWhere(`${PICKABLE_SQL} AND ${WALKED_SQL}`)
    expect(walked).toEqual(['Sample County Rail Bed', 'Example Switchyard', 'Demo Dam Walk'].map(placeId))
  })
})

describe('an extra', () => {
  it('is a standout to look at from the road, and never a pick', async () => {
    expect(await idsWhere(EXTRA_SQL)).toEqual(['Mockford Grain Elevator', 'Demo Smokestack'].map(placeId))
    expect(await idsWhere(`${EXTRA_SQL} AND ${PICKABLE_SQL}`)).toEqual([])
  })
})

describe('a parking spot that counts', () => {
  it('is the same in the query and in code', async () => {
    const rows = await rowsOf<{ state: string; reach: string; usable: number }>(`SELECT s.state, s.reach, (${USABLE_SPOT_SQL}) AS usable FROM parking_spots s`)
    expect(new Set(rows.map((row) => row.usable)).size).toBe(2)
    for (const row of rows) expect(isUsableSpot(row), `${row.state} ${row.reach}`).toBe(row.usable === 1)
  })

  it('is shown by the owner’s preference first, then by the shortest way on foot', async () => {
    const shown = async (name: string) => (await rowsOf<{ id: string }>(`SELECT ${SHOWN_SPOT_ID_SQL} AS id FROM places p WHERE p.id = ?`, placeId(name)))[0]!.id
    expect(await shown('Fixture Brickworks')).toBe(fixtureId('spot', 6, 2))
    expect(await shown('Fixture State Park')).toBe(fixtureId('spot', 12, 1))
    // The lot across the stream is nearer on the map and never shown.
    expect(await shown('Example Mill Ruins')).toBe(fixtureId('spot', 1, 1))
  })
})
