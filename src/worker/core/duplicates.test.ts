// When two records are one place, and finding a place by its name.
import { beforeAll, describe, expect, it } from 'vitest'
import { TOWNS, placeId } from '../../../fixtures/sample-county/index.ts'
import { env, loadSample } from '../../../tests/worker/db.ts'
import { findDuplicate, likeNames, maybeDuplicate, placesNear } from './duplicates.ts'
import { distanceM, estimateDriveMin } from './geo.ts'
import { searchPlaces } from './search.ts'

beforeAll(() => loadSample())

const MILL = { lat: 30.563, lon: -39.412 }

describe('duplicates', () => {
  it('tries the source’s own record, then a shared identifier, then near with a like name', async () => {
    const own = await findDuplicate(env.DB, { name: 'Anything', lat: null, lon: null, refs: [{ source: 'osm', source_ref: 'fixture-1' }] })
    expect(own).toMatchObject({ rule: 'same-record', place: { id: placeId('Example Mill Ruins') } })

    const shared = await findDuplicate(env.DB, { name: 'Anything', lat: null, lon: null, refs: [{ source: 'nrhp', source_ref: 'new' }, { source: 'wikidata', source_ref: 'fixture-1' }] })
    expect(shared).toMatchObject({ rule: 'shared-identifier', place: { id: placeId('Example Mill Ruins') } })

    const near = await findDuplicate(env.DB, { name: 'The EXAMPLE mill-ruins', lat: MILL.lat + 0.001, lon: MILL.lon, refs: [{ source: 'nrhp', source_ref: 'new' }] })
    expect(near).toMatchObject({ rule: 'near-and-alike', place: { id: placeId('Example Mill Ruins') } })
  })

  it('keeps two places apart when they are far, or near under other names', async () => {
    expect(await findDuplicate(env.DB, { name: 'Example Mill Ruins', lat: MILL.lat + 0.002, lon: MILL.lon, refs: [] })).toBeNull()
    expect(await findDuplicate(env.DB, { name: 'Example Weir', ...MILL, refs: [] })).toBeNull()
    expect(maybeDuplicate({ name: 'Example Weir', ...MILL, refs: [] }, { name: 'Example Mill Ruins', ...MILL, refs: [] })).toBe(true)
    expect(likeNames('', '')).toBe(false)
  })

  it('answers with the place a duplicate turned out to be', async () => {
    const found = await findDuplicate(env.DB, { name: 'Testbury Quarry', lat: null, lon: null, refs: [{ source: 'seed', source_ref: 'fixture-39' }] })
    expect(found?.place.id).toBe(placeId('Testbury Quarry Pond'))
  })

  it('lists what is within a distance, nearest first', async () => {
    const near = await placesNear(env.DB, TOWNS.mockford, 1200)
    expect(near.map((place) => place.id)).toEqual(['Mockford Grain Elevator', 'Mockford Underpass Murals'].map(placeId))
    expect(near[0]!.distance_m).toBeCloseTo(distanceM(TOWNS.mockford, { lat: 30.624, lon: -39.305 }), 6)
  })
})

describe('a search by name', () => {
  it('finds every word in any order, the ones that start with the text first, and leaves out the retired', async () => {
    expect((await searchPlaces(env.DB, 'quarry')).map((place) => place.name)).toEqual(['Testbury Quarry Pond'])
    expect((await searchPlaces(env.DB, 'row demo')).map((place) => place.name)).toEqual(['Demo Kiln Row'])
    expect((await searchPlaces(env.DB, 'sample', { limit: 2 })).map((place) => place.name)).toEqual(['Sample County Rail Bed', 'Sample Creek Wildlife Area'])
    expect(await searchPlaces(env.DB, 'drive-in')).toEqual([])
    expect(await searchPlaces(env.DB, '%')).toEqual([])
    expect(await searchPlaces(env.DB, '  ')).toEqual([])
  })
})

describe('an estimate', () => {
  it('is the straight line by the formula of the decision record, rounded up', () => {
    const to = { lat: 30.6, lon: -39.5 }
    expect(distanceM(TOWNS.sampletown, to)).toBeGreaterThan(11_100)
    expect(distanceM(TOWNS.sampletown, to)).toBeLessThan(11_140)
    expect(estimateDriveMin(TOWNS.sampletown, to, { detour: 1.3, kmh: 65 })).toBe(14)
    expect(estimateDriveMin(to, to, { detour: 1.3, kmh: 65 })).toBe(0)
  })
})
