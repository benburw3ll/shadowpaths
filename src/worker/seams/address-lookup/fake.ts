// The address lookup's fake, for tests and `pnpm dev`: a fixed table of the invented region.
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { LookupMatch } from '../../../shared/contracts/start.ts'
import { addressRow, suggestFrom } from './suggest.ts'
import type { AddressLookupSeam, FoundOnMap } from './types.ts'

/** Every address there is. Two towns have an Example Street, so typing only that has two answers. */
export const FAKE_ADDRESSES: readonly LookupMatch[] = [
  { address: '1 Example Street, Sampletown', lat: 30.5, lon: -39.5 },
  { address: '1 Example Street, Mockford', lat: 30.62, lon: -39.31 },
  { address: '22 Placeholder Road, Testbury', lat: 30.34, lon: -39.72 },
  { address: '7 Specimen Lane, Exampleton', lat: 30.78, lon: -39.64 },
]

const onMap = (map_ref: string, kind: FoundOnMap['kind'], name: string, about: string, lat: number, lon: number): FoundOnMap => ({ id: map_ref, kind, name, about, lat, lon, map_ref })

/**
 * What the invented map can be searched for, beside the addresses. The first is a place of the
 * invented list under the id its pull gave it, and the second is one of them by its name and
 * point alone: both are in the list already. The rest are on the map and in no list with a
 * location: the lookout is a place the seed review asks the owner to put on the map.
 */
export const FAKE_ON_MAP: readonly FoundOnMap[] = [
  onMap('fixture-1', 'place', 'Example Mill Ruins', 'Sampletown, ZZ', 30.563, -39.412),
  onMap('way/9002', 'place', 'The Fixture Brickworks', 'Testbury, ZZ', 30.2301, -39.3901),
  onMap('way/9003', 'place', 'The Placeholder Landing', 'Mockford, ZZ', 30.633, -39.327),
  onMap('way/9004', 'place', 'Specimen Lock and Dam', 'Exampleton, ZZ', 30.772, -39.668),
  onMap('node/9005', 'place', 'Placeholder Weir', 'Testbury, ZZ', 30.345, -39.708),
  onMap('node/9008', 'place', 'Fixture Fire Lookout', 'Exampleton, ZZ', 30.842, -39.581),
  onMap('relation/9006', 'area', 'Sampletown', 'Sample County, ZZ', 30.5, -39.5),
  onMap('way/9007', 'area', 'Placeholder Road', 'Testbury, ZZ', 30.341, -39.722),
]

/** Typing this makes the fake fail, as when the service is down. */
export const FAKE_OUTAGE = 'the lookup is down'

export interface FakeAddressLookup extends AddressLookupSeam {
  /** How many calls were made to it. */
  readonly calls: { lookup: number; suggest: number }
  /** Where the last search was told to prefer answers around. */
  readonly near: { last: LatLon | null }
}

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/\bst\b/g, 'street')
    .replace(/\brd\b/g, 'road')
    .replace(/\bln\b/g, 'lane')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

export function fakeAddressLookup(): FakeAddressLookup {
  const calls = { lookup: 0, suggest: 0 }
  const near: FakeAddressLookup['near'] = { last: null }
  // An address is found by its whole words.
  const exact = async (text: string) => {
    if (text === FAKE_OUTAGE) throw new Error('the fake address lookup is down')
    const typed = words(text)
    return FAKE_ADDRESSES.filter(({ address }) => typed.every((word) => words(address).includes(word)))
  }
  // The map: every word typed starts a word of the row, so a name half typed finds it.
  const suggest = suggestFrom(
    {
      async search(text, around) {
        near.last = around
        if (text === FAKE_OUTAGE) throw new Error('the fake map search is down')
        const typed = words(text)
        return [...FAKE_ON_MAP, ...FAKE_ADDRESSES.map(addressRow)].filter((row) => typed.every((word) => words(`${row.name} ${row.about}`).some((has) => has.startsWith(word))))
      },
    },
    exact,
  )
  return {
    calls,
    near,
    lookup(text) {
      calls.lookup++
      return exact(text)
    },
    // As the real one is put together: the exact addresses, then what the map has.
    suggest(text, around, given) {
      calls.suggest++
      return suggest(text, around, given)
    },
    // No device asks a search itself here.
    searchUrl: async () => null,
  }
}
