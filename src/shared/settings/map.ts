// Settings under `map.`.
// `docs/adr/0005-drive-time-map-and-address-lookup.md`, decision 5, and
// `docs/adr/0010-finding-a-place-as-it-is-typed.md`.
import { z } from 'zod'
import { defineSettings, setting } from './define.ts'

/** A service's address: https, and nothing after the path that could carry a key. */
const ServiceUrl = z
  .url({ protocol: /^https$/ })
  .max(300)
  .refine((url) => !/[?#]/.test(url) && !url.endsWith('/'), 'an address with no question mark, no # and no slash at the end')

export const mapSettings = defineSettings('map', {
  // If the tile service ends, another style takes its place with no change to code.
  'map.style_url': setting(z.url(), 'https://tiles.openfreemap.org/styles/liberty', "The address of the map's style."),
  // The public search server promises nothing about staying up. Any other Photon server answers the same way.
  // The browser asks it, so a server named here must answer a page of another site (docs/adr/0011).
  'map.search_url': setting(ServiceUrl, 'https://photon.komoot.io/api', "The open map's search, for finding a place or an address as it is typed."),
})
