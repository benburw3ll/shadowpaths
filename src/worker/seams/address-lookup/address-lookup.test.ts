import { describe, expect, it, vi } from 'vitest'
import { env } from '../../../../tests/worker/db.ts'
import { censusAddressLookup, readable } from './census.ts'
import { FAKE_OUTAGE, fakeAddressLookup } from './fake.ts'
import { addressLookupSeam } from './index.ts'
import { photonMapSearch } from './photon.ts'
import { addressRow, readsLikeAddress, suggestFrom } from './suggest.ts'
import type { FoundOnMap } from './types.ts'

/** The service's answer, cut to what is read and a little more, for an invented address. */
const answer = {
  result: {
    input: { benchmark: { benchmarkName: 'Public_AR_Current' } },
    addressMatches: [
      { matchedAddress: '1 EXAMPLE ST, SAMPLETOWN, ZZ, 00000', coordinates: { x: -39.5, y: 30.5 }, tigerLine: { side: 'L' } },
      { matchedAddress: '1 EXAMPLE ST, SAMPLETOWN, ZZ, 00000', coordinates: { x: -39.5, y: 30.5 }, tigerLine: { side: 'R' } },
      { matchedAddress: '1 EXAMPLE ST, MOCKFORD, ZZ, 00001', coordinates: { x: -39.31, y: 30.62 } },
    ],
  },
}

describe('the Census geocoder', () => {
  it('asks what docs/adr/0005 names, once, and reads the points', async () => {
    const asked: string[] = []
    const seam = censusAddressLookup(async (input) => {
      asked.push(String(input))
      return Response.json(answer)
    })
    expect(await seam.lookup('1 Example St & Co, Sampletown')).toEqual([
      { address: '1 Example St, Sampletown, ZZ 00000', lat: 30.5, lon: -39.5 },
      { address: '1 Example St, Mockford, ZZ 00001', lat: 30.62, lon: -39.31 },
    ])
    expect(asked).toHaveLength(1)
    const url = new URL(asked[0]!)
    expect(url.origin + url.pathname).toBe('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress')
    expect(Object.fromEntries(url.searchParams)).toEqual({ address: '1 Example St & Co, Sampletown', benchmark: 'Public_AR_Current', format: 'json' })
  })

  it('says it did not answer, and never what was asked, when it is down or answers a page', async () => {
    const failing = [() => Promise.reject(new Error('could not fetch ?address=1+Example+Street')), async () => new Response('<h1>Busy</h1>', { status: 200 }), async () => new Response('{}', { status: 500 })]
    for (const call of failing) {
      const error = await censusAddressLookup(call).lookup('1 Example Street').catch((thrown: unknown) => thrown)
      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).toBe('the address lookup did not answer')
      expect((error as Error).cause).toBeUndefined()
    }
  })

  it('writes an address the way a person does', () => {
    expect(readable('22-B OLD PLACEHOLDER RD, EAST TESTBURY, ZZ, 00002')).toBe('22-B Old Placeholder Rd, East Testbury, ZZ 00002')
  })
})

describe('the fake', () => {
  it('stands in for the service in tests and in development', async () => {
    expect(await addressLookupSeam(env).lookup('1 Example St, Sampletown')).toEqual([{ address: '1 Example Street, Sampletown', lat: 30.5, lon: -39.5 }])
  })

  it('has two answers, none, and an outage', async () => {
    const fake = fakeAddressLookup()
    expect(await fake.lookup('1 Example Street')).toHaveLength(2)
    expect(await fake.lookup('400 Nowhere')).toEqual([])
    await expect(fake.lookup(FAKE_OUTAGE)).rejects.toThrow()
    expect(fake.calls.lookup).toBe(3)
  })
})

/** The search's answer for invented things, cut to what is read and a little more. */
const found = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-39.412, 30.563] }, properties: { osm_type: 'W', osm_id: 41, osm_key: 'historic', osm_value: 'ruins', type: 'other', name: 'Example Mill Ruins', street: 'Mill Lane', city: 'Sampletown', county: 'Sample County', state: 'ZZ', country: 'Nowhere', countrycode: 'ZZ' } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-39.42, 30.571] }, properties: { osm_type: 'W', osm_id: 42, type: 'other', name: 'Example Mill Ruins', street: 'Weir Road', city: 'Sampletown', state: 'ZZ' } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-39.5, 30.5] }, properties: { osm_type: 'N', osm_id: 43, type: 'house', housenumber: '1', street: 'Example Street', city: 'Sampletown', state: 'ZZ', postcode: '00000' } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-39.5, 30.5] }, properties: { osm_type: 'R', osm_id: 44, type: 'city', name: 'Sampletown', county: 'Sample County', state: 'ZZ', country: 'Nowhere' } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-39.6, 30.6] }, properties: { osm_type: 'W', osm_id: 45, type: 'other' } },
    { type: 'Feature', properties: { name: 'Nowhere at all' } },
  ],
}
const settings = async () => ({ url: 'https://search.example.com/api', contact: '' })
const row = (over: Partial<FoundOnMap>): FoundOnMap => ({ id: 'way/1', kind: 'place', name: 'Example Mill Ruins', about: 'Sampletown, ZZ', lat: 30.563, lon: -39.412, map_ref: 'way/1', ...over })

describe("the open map's search", () => {
  it('asks what docs/adr/0010 names, once, and reads each answer as a row', async () => {
    const asked: { url: URL; agent: string | null }[] = []
    const search = photonMapSearch({
      settings,
      call: async (input, init) => {
        asked.push({ url: new URL(String(input)), agent: new Headers(init?.headers).get('user-agent') })
        return Response.json(found)
      },
    })
    expect(await search.search('example mill', { lat: 30.5, lon: -39.5 })).toEqual([
      // Two of one name in one town are told apart by their street.
      row({ id: 'way/41', map_ref: 'way/41', about: 'Mill Lane, Sampletown, ZZ' }),
      row({ id: 'way/42', map_ref: 'way/42', about: 'Weir Road, Sampletown, ZZ', lat: 30.571, lon: -39.42 }),
      row({ id: 'node/43', map_ref: 'node/43', kind: 'address', name: '1 Example Street', about: 'Sampletown, ZZ 00000', lat: 30.5, lon: -39.5 }),
      row({ id: 'relation/44', map_ref: 'relation/44', kind: 'area', name: 'Sampletown', about: 'Sample County, ZZ', lat: 30.5, lon: -39.5 }),
    ])
    expect(asked).toHaveLength(1)
    expect(asked[0]!.url.origin + asked[0]!.url.pathname).toBe('https://search.example.com/api')
    expect(Object.fromEntries(asked[0]!.url.searchParams)).toEqual({ q: 'example mill', limit: '6', lang: 'en', lat: '30.5', lon: '-39.5', zoom: '9' })
    expect(asked[0]!.agent).toBe('Shadowpaths/1.0 (a personal app)')

    await search.search('example mill', null)
    expect(Object.fromEntries(asked[1]!.url.searchParams), 'with no Home, nowhere is preferred').toEqual({ q: 'example mill', limit: '6', lang: 'en' })
  })

  it('says it did not answer, and never what was typed, when it is down or answers a page', async () => {
    const failing = [() => Promise.reject(new Error('could not fetch ?q=example+mill')), async () => new Response('<h1>Busy</h1>', { status: 200 }), async () => new Response('{}', { status: 429 })]
    for (const call of failing) {
      const error = await photonMapSearch({ settings, call })
        .search('example mill', null)
        .catch((thrown: unknown) => thrown)
      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).toBe('the map search did not answer')
      expect((error as Error).cause).toBeUndefined()
    }
  })
})

describe('what is offered while typing', () => {
  const exact = { address: '1 Example St, Sampletown, ZZ 00000', lat: 30.5, lon: -39.5 }
  const door = row({ id: 'node/43', map_ref: 'node/43', kind: 'address', name: '1 Example Street', lat: 30.5004, lon: -39.5003 })
  const mill = row({})

  it('asks the geocoder too only once the words read like a street address', async () => {
    expect(['1 Example St Sampletown ZZ', '22b Old Placeholder Rd, Testbury'].map(readsLikeAddress)).toEqual([true, true])
    expect(['example mill ruins', '1 Example', '1 Example St', 'the 1 example street sampletown'].map(readsLikeAddress)).toEqual([false, false, false, false])

    const asked: string[] = []
    const suggest = suggestFrom({ search: async () => [mill, door] }, async (text) => {
      asked.push(text)
      return [exact]
    })
    expect(await suggest('example mill ruins', null)).toEqual([mill, door])
    expect(asked).toEqual([])
    // The house the map has at that door is the geocoder's address again.
    expect(await suggest('1 Example St Sampletown ZZ', null)).toEqual([addressRow(exact), mill])
    expect(addressRow(exact)).toEqual({ id: 'address:1 Example St, Sampletown, ZZ 00000', kind: 'address', name: '1 Example St', about: 'Sampletown, ZZ 00000', lat: 30.5, lon: -39.5, map_ref: null })
    expect(asked).toEqual(['1 Example St Sampletown ZZ'])
  })

  it('still answers with one service down, and says so with nothing to show', async () => {
    const down = async (): Promise<never> => {
      throw new Error('down')
    }
    expect(await suggestFrom({ search: down }, async () => [exact])('1 Example St Sampletown ZZ', null)).toEqual([addressRow(exact)])
    expect(await suggestFrom({ search: async () => [mill] }, down)('1 Example St Sampletown ZZ', null)).toEqual([mill])
    await expect(suggestFrom({ search: down }, async () => [])('1 Example St Sampletown ZZ', null)).rejects.toThrow('the map search did not answer')
    await expect(suggestFrom({ search: down }, async () => [exact])('example mill', null)).rejects.toThrow('the map search did not answer')
  })

  it('takes what the device found on the map, and does not ask the map again', async () => {
    let asked = 0
    const suggest = suggestFrom(
      {
        search: async () => {
          asked++
          throw new Error('turned away')
        },
      },
      async () => [exact],
    )
    // The exact address goes in front of the device's rows, and the house it names is left out.
    expect(await suggest('1 Example St Sampletown ZZ', null, { onMap: [mill, door] })).toEqual([addressRow(exact), mill])
    expect(await suggest('example mill', null, { onMap: [mill] })).toEqual([mill])
    expect(await suggest('nothing by that name', null, { onMap: [] }), 'the device found nothing: that is an answer').toEqual([])
    expect(asked).toBe(0)
  })

  it("lists only exact addresses for a start point, and never asks the map for one", async () => {
    let asked = 0
    const map = {
      search: async () => {
        asked++
        return [mill]
      },
    }
    const suggest = suggestFrom(map, async () => [exact])
    expect(await suggest('1 Example St Sampletown ZZ', null, { addressesOnly: true })).toEqual([addressRow(exact)])
    expect(await suggest('example mill ruins', null, { addressesOnly: true }), 'a name is not an address').toEqual([])
    // With the lookup down the list is empty, and Look up is where it says so.
    const down = suggestFrom(map, async () => {
      throw new Error('down')
    })
    expect(await down('1 Example St Sampletown ZZ', null, { addressesOnly: true })).toEqual([])
    expect(asked).toBe(0)
  })

  it('logs the status alone when the search turns the Worker away', async () => {
    const lines: string[] = []
    const log = vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line))
    await expect(photonMapSearch({ settings, call: async () => new Response('Too many: example mill', { status: 429 }) }).search('example mill', null)).rejects.toThrow()
    log.mockRestore()
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0]!)).toMatchObject({ event: 'map_search_no_answer', status: 429 })
    expect(lines[0]).not.toContain('example')
  })

  it('has a fake that finds a name half typed, an address, nothing, and an outage', async () => {
    const fake = fakeAddressLookup()
    expect((await fake.suggest('exam mil', { lat: 30.5, lon: -39.5 })).map((found) => found.name)).toEqual(['Example Mill Ruins'])
    expect(fake.near.last).toEqual({ lat: 30.5, lon: -39.5 })
    expect((await fake.suggest('1 example st', null)).map((found) => `${found.kind}: ${found.name}, ${found.about}`)).toEqual(['address: 1 Example Street, Sampletown', 'address: 1 Example Street, Mockford'])
    expect(await fake.suggest('nowhere at all', null)).toEqual([])
    await expect(fake.suggest(FAKE_OUTAGE, null)).rejects.toThrow()
    expect(fake.calls.suggest).toBe(4)
    expect((await addressLookupSeam(env).suggest('placeholder land', null)).map((found) => found.name)).toEqual(['The Placeholder Landing'])
    // As the real one does: only a whole address for a start point, and no device is sent to a search.
    expect((await fake.suggest('22 placeholder road testbury', null, { addressesOnly: true })).map((found) => found.name)).toEqual(['22 Placeholder Road'])
    expect(await fake.suggest('placeholder', null, { addressesOnly: true })).toEqual([])
    expect(await fake.suggest(FAKE_OUTAGE, null, { onMap: [] })).toEqual([])
    expect(await addressLookupSeam(env).searchUrl()).toBeNull()
  })
})
