// A finder: the National Register of Historic Places (docs/adr/0004, decision 1). It keeps a
// listing's number, its name and its point. A listing says nothing about whether anyone may enter,
// so it never sets an access: it can only make a place seen from the road worth the stop. Most of the
// register is houses, banks and churches, so only old works are brought in from it; any other listing
// is kept only for a place that is in the list already.
import { z } from 'zod'
import type { Fetching } from '../files.ts'
import { type Layer, fetchPages, readPages } from '../arcgis.ts'
import type { Skipped, SourceRecord } from '../record.ts'
import { stateName } from '../states.ts'

const Listing = z.object({
  properties: z.object({ NRIS_Refnum: z.string(), RESNAME: z.string().nullable() }),
  geometry: z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) }).nullable(),
})

const layerFor = (state: string): Layer<z.infer<typeof Listing>> => ({
  url: 'https://mapservices.nps.gov/arcgis/rest/services/cultural_resources/nrhp_locations/MapServer/0',
  // A listing that was removed is not one any more, and a building that is gone is nothing to see.
  where: () => `State='${stateName(state).toUpperCase()}' AND STATUS='Listed' AND (IS_EXTANT IS NULL OR IS_EXTANT<>'False')`,
  fields: ['NRIS_Refnum', 'RESNAME'],
  feature: Listing,
})

export const fetchRegister = (fetching: Fetching, state: string): Promise<string> => fetchPages(fetching, `nrhp-${state}.ndjson`, layerFor(state))

const OLD_WORKS = /\b(mills?|mines?|bridges?|kilns?|furnaces?|quarr(y|ies)|elevators?|forts?|depots?|ruins?)\b/i

/** Whether a listing's name says it is something odd to walk to. The register has no field that does. */
export const isOldWorks = (name: string): boolean => OLD_WORKS.test(name)

/** Register numbers are eight digits or more, and some copies lose the zeros they begin with. */
export const listingRef = (number: string): string | null => (/^\d{4,9}$/.test(number.trim()) ? number.trim().padStart(8, '0') : null)

export async function registerRecords(path: string, tags: readonly string[]): Promise<{ records: SourceRecord[]; skipped: Skipped }> {
  const skipped: Skipped = { nameless: 0, private: 0 }
  const records = new Map<string, SourceRecord>()
  for await (const { properties, geometry } of readPages(path, Listing)) {
    const source_ref = listingRef(properties.NRIS_Refnum)
    const name = properties.RESNAME?.trim()
    if (source_ref === null || geometry === null) continue
    if (!name) skipped.nameless++
    // One listing can have several points. The first is the place.
    else if (!records.has(source_ref)) {
      const [lon, lat] = geometry.coordinates
      records.set(source_ref, { source: 'nrhp', source_ref, name, url: null, at: { lat, lon }, summary: null, tags, also: [], was: [], unit: null, or_at: [] })
    }
  }
  return { records: [...records.values()], skipped }
}
