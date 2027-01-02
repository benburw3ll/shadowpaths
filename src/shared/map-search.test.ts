// What both halves ask the map's search and read from it. Each row's reading is proven through the
// Worker's own search, in src/worker/seams/address-lookup/address-lookup.test.ts.
import { describe, expect, it } from 'vitest'
import { FoundOnMap } from './contracts/start.ts'
import { mapSearchUrl, readMapSearch, readsLikeAddress } from './map-search.ts'

describe("the map's search", () => {
  it('is asked for six rows in English, around a rough point when there is one', () => {
    const near = new URL(mapSearchUrl('https://search.example.com/api', 'example mill & weir', { lat: 30.6, lon: -39.4 }))
    expect(near.origin + near.pathname).toBe('https://search.example.com/api')
    expect(Object.fromEntries(near.searchParams)).toEqual({ q: 'example mill & weir', limit: '6', lang: 'en', lat: '30.6', lon: '-39.4', zoom: '9' })
    expect(Object.fromEntries(new URL(mapSearchUrl('https://search.example.com/api', 'example mill', null)).searchParams)).toEqual({ q: 'example mill', limit: '6', lang: 'en' })
  })

  it('reads rows the Worker will take from a device, and knows what is not an answer', () => {
    const long = 'Example '.repeat(40).trim()
    const rows = readMapSearch({
      features: [
        { geometry: { coordinates: [-39.412, 30.563] }, properties: { osm_type: 'W', osm_id: 41, type: 'other', name: 'Example Mill Ruins', city: 'Sampletown', state: 'ZZ' } },
        // No id on the map, and a name longer than a row holds.
        { geometry: { coordinates: [-39.5, 30.5] }, properties: { name: long, city: 'Sampletown', state: 'ZZ' } },
        { geometry: { coordinates: [-39.5, 30.5] }, properties: { type: 'other' } },
        'not a thing',
      ],
    })
    expect(rows).toHaveLength(2)
    expect(rows![0]).toEqual({ id: 'way/41', kind: 'place', name: 'Example Mill Ruins', about: 'Sampletown, ZZ', lat: 30.563, lon: -39.412, map_ref: 'way/41' })
    expect(rows!.every((row) => FoundOnMap.safeParse(row).success)).toBe(true)
    expect(readMapSearch({ features: [] })).toEqual([])
    expect([undefined, '<h1>Busy</h1>', { message: 'Too many requests' }].map(readMapSearch)).toEqual([null, null, null])
  })

  it('tells a street address from a name', () => {
    expect(['1 Example St Sampletown ZZ', '22b Old Placeholder Rd, Testbury'].map(readsLikeAddress)).toEqual([true, true])
    expect(['example mill ruins', '1 Example St', 'the 1 example street sampletown'].map(readsLikeAddress)).toEqual([false, false, false])
  })
})
