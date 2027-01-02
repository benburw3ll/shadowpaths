// What is offered while the owner types (docs/adr/0010): the open map's search, with the Census
// geocoder beside it once the words read like a street address. The open map knows places by name
// and lacks many house numbers; the geocoder knows house numbers and no place by name.
import type { LookupMatch } from '../../../shared/contracts/start.ts'
import { distanceM } from '../../core/geo.ts'
import type { MapSearch } from './photon.ts'
import type { AddressLookupSeam, FoundOnMap } from './types.ts'

const ADDRESSES_AT_MOST = 3
const ROWS_AT_MOST = 8
/** A house the map has this near an address the geocoder found is that address again. */
const SAME_DOOR_M = 150

/** A house number, then a street and a town: "12 Example St Sampletown". */
export function readsLikeAddress(text: string): boolean {
  return /^\d+[a-z]?(\s+\S+){3,}/i.test(text.trim())
}

/** "1 Example St, Sampletown, ZZ 00000" as a row: the door, and where it is. */
export function addressRow({ address, lat, lon }: LookupMatch): FoundOnMap {
  const [door = address, ...rest] = address.split(',').map((part) => part.trim())
  return { id: `address:${address}`.slice(0, 220), kind: 'address', name: door.slice(0, 200), about: rest.join(', ').slice(0, 200), lat, lon, map_ref: null }
}

export function suggestFrom(map: MapSearch, exactAddress: AddressLookupSeam['lookup']): AddressLookupSeam['suggest'] {
  return async (text, near) => {
    const [onMap, exact] = await Promise.allSettled([map.search(text, near), readsLikeAddress(text) ? exactAddress(text) : Promise.resolve([])])
    const addresses = exact.status === 'fulfilled' ? exact.value.slice(0, ADDRESSES_AT_MOST).map(addressRow) : []
    // With the map's search down, "nothing found" would be a guess.
    if (onMap.status === 'rejected' && addresses.length === 0) throw new Error('the map search did not answer')
    const others = onMap.status === 'fulfilled' ? onMap.value.filter((found) => !(found.kind === 'address' && addresses.some((address) => distanceM(address, found) <= SAME_DOOR_M))) : []
    return [...addresses, ...others].slice(0, ROWS_AT_MOST)
  }
}
