// Settings under `map.`. FROZEN after wave 1.
// `docs/adr/0005-drive-time-map-and-address-lookup.md`, decision 5.
import { z } from 'zod'
import { defineSettings, setting } from './define.ts'

export const mapSettings = defineSettings('map', {
  // If the tile service ends, another style takes its place with no change to code.
  'map.style_url': setting(z.url(), 'https://tiles.openfreemap.org/styles/liberty', "The address of the map's style."),
})
