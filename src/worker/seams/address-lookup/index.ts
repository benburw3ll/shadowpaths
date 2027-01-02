// Which address lookup the app talks to.
import type { Env } from '../../env.ts'
import { loadSettings } from '../../lib/settings.ts'
import { callsForReal } from '../real.ts'
import { censusAddressLookup } from './census.ts'
import { fakeAddressLookup } from './fake.ts'
import { photonMapSearch } from './photon.ts'
import { suggestFrom } from './suggest.ts'
import type { AddressLookupSeam } from './types.ts'

export type { AddressLookupSeam, FoundOnMap } from './types.ts'

/** A list shown while the owner types is not worth a long wait for the geocoder. */
const TYPING_PATIENCE_MS = 4_000

export function addressLookupSeam(env: Env): AddressLookupSeam {
  // Written out as well, so a build holds no way to the fakes.
  if (import.meta.env.DEV && !callsForReal(env, 'address')) return fakeAddressLookup()
  const settings = async () => {
    const all = await loadSettings(env.DB)
    return { url: all['map.search_url'], contact: all['sources.contact'] }
  }
  return {
    lookup: censusAddressLookup().lookup,
    suggest: suggestFrom(photonMapSearch({ settings }), censusAddressLookup(undefined, TYPING_PATIENCE_MS).lookup),
    searchUrl: async () => (await settings()).url,
  }
}
