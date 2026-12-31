// Settings under `sources.`. Owned by the check-and-pulls lane after wave 1.
// `docs/adr/0004-sources.md`, decisions 6, 7 and 8, and `docs/adr/0009-corrections-from-the-official-pages.md`.
import { z } from 'zod'
import { StateKey } from '../contracts/core.ts'
import { defineSettings, setting } from './define.ts'

/** A service's address: https, and nothing after the path that could carry a key. */
const ServiceUrl = z
  .url({ protocol: /^https$/ })
  .max(300)
  .refine((url) => !/[?#]/.test(url) && !url.endsWith('/'), 'an address with no question mark, no # and no slash at the end')

export const sourcesSettings = defineSettings('sources', {
  // Which states are on is private: it starts empty and the owner fills it in Settings.
  'sources.states': setting(z.array(StateKey).max(60), [], 'The states that are on, as lower-case postal codes.'),
  'sources.parking_search_m': setting(z.number().int().min(50).max(5000), 800, 'How far from a place or its way in mapped parking is looked for, in metres.'),
  'sources.parking_walk_max_m': setting(z.number().int().min(50).max(5000), 1000, 'The longest way on foot from a parking spot to its place that still counts, in metres.'),
  'sources.view_only_max_m': setting(z.number().int().min(10).max(1000), 100, 'An undecided place this near a public road is "look from the road".'),
  'sources.rows_per_day': setting(z.number().int().min(100).max(95000), 60000, 'A pull stops for the day after writing this many rows.'),
  // A contact address goes in the User-Agent only if the owner sets one here, never in code.
  'sources.contact': setting(z.string().max(200), '', 'A contact address for the User-Agent of outside calls. Empty sends none.'),
  // Volunteers run the map's query service, and its public instances come and go.
  'sources.map_url': setting(ServiceUrl, 'https://overpass.private.coffee/api/interpreter', "The open map's query service, for the check of one place."),
  'sources.land_url': setting(ServiceUrl, 'https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/Manager_Name_PADUS/FeatureServer/0', "The protected-areas service, for the public land at a point and for a state's pull."),
})
