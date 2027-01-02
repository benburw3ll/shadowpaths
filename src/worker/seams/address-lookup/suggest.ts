// What is offered while the owner types (docs/adr/0010): the open map's search, with the Census
// geocoder beside it once the words read like a street address. The open map knows places by name
// and lacks many house numbers; the geocoder knows house numbers and no place by name.
import { type LookupMatch, SUGGEST_AT_MOST } from '../../../shared/contracts/start.ts'
import { readsLikeAddress } from '../../../shared/map-search.ts'
import { distanceM } from '../../core/geo.ts'
import type { MapSearch } from './photon.ts'
import type { AddressLookupSeam, FoundOnMap } from './types.ts'

export { readsLikeAddress }

const ADDRESSES_AT_MOST = 3
/** A house the map has this near an address the geocoder found is that address again. */
const SAME_DOOR_M = 150

/** "1 Example St, Sampletown, ZZ 00000" as a row: the door, and where it is. */
export function addressRow({ address, lat, lon }: LookupMatch): FoundOnMap {
  const [door = address, ...rest] = address.split(',').map((part) => part.trim())
  return { id: `address:${address}`.slice(0, 220), kind: 'address', name: door.slice(0, 200), about: rest.join(', ').slice(0, 200), lat, lon, map_ref: null }
}

export function suggestFrom(map: MapSearch, exactAddress: AddressLookupSeam['lookup']): AddressLookupSeam['suggest'] {
  return async (text, near, { onMap: given, addressesOnly = false } = {}) => {
    // The device has asked the map already, or the map is not to be asked at all (docs/adr/0011).
    const theMap = addressesOnly ? Promise.resolve([]) : given ? Promise.resolve(given) : map.search(text, near)
    const [onMap, exact] = await Promise.allSettled([theMap, readsLikeAddress(text) ? exactAddress(text) : Promise.resolve([])])
    const addresses = exact.status === 'fulfilled' ? exact.value.slice(0, ADDRESSES_AT_MOST).map(addressRow) : []
    // With the map's search down, "nothing found" would be a guess.
    if (onMap.status === 'rejected' && addresses.length === 0) throw new Error('the map search did not answer')
    const others = onMap.status === 'fulfilled' ? onMap.value.filter((found) => !(found.kind === 'address' && addresses.some((address) => distanceM(address, found) <= SAME_DOOR_M))) : []
    return [...addresses, ...others].slice(0, SUGGEST_AT_MOST)
  }
}
