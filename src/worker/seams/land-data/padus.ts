// The public land at a point, from the Protected Areas Database of the United States (docs/adr/0004,
// decisions 1 and 6; docs/adr/0009). Its open query service answers for one point; a pull pages
// through the same layer for a state (cli/sources/padus/).
//
// Only land that is owned counts (`Category` is `Fee`): the other shapes can cover private land.
import { z } from 'zod'
import type { LandKind, LatLon } from '../../../shared/contracts/core.ts'
import { userAgent } from '../map-data/user-agent.ts'
import type { LandAccess, LandDataSeam, LandUnit } from './types.ts'

const PATIENCE_MS = 15_000

/** The record itself: PAD-US 4.1, U.S. Geological Survey. */
export const PADUS_PAGE = 'https://doi.org/10.5066/P96WBCHS'

export const PADUS_FIELDS = ['Unit_Nm', 'Pub_Access', 'Access_Src', 'Mang_Type', 'Mang_Name', 'Des_Tp', 'Category'] as const

const text = z.string().nullish().transform((value) => value?.trim() ?? '')
/** One unit's row, as the layer gives it. */
export const PadusRow = z.object({ Unit_Nm: text, Pub_Access: text, Access_Src: text, Mang_Type: text, Mang_Name: text, Des_Tp: text, Category: text })
export type PadusRow = z.infer<typeof PadusRow>

const ACCESS: Readonly<Record<string, LandAccess>> = { OA: 'open', RA: 'restricted', XA: 'closed', UK: 'unknown' }

/**
 * The kind of land. The federal agencies are told by who manages it. A state's units are told by
 * the kind the record gives and by the unit's own name, because one code covers both its forests
 * and its wildlife areas.
 */
export function landKindOf(row: PadusRow): LandKind {
  const name = row.Unit_Nm.toLowerCase()
  switch (row.Mang_Name) {
    case 'USFS':
      return 'national-forest'
    case 'NPS':
      return 'national-park'
    case 'FWS':
      return 'national-wildlife-refuge'
    case 'USACE':
      return 'army-corps'
  }
  if (row.Mang_Type === 'STAT') {
    if (/\b(scientific|natural) (and|&) (natural|scientific) area|\bsna\b|natural area/.test(name)) return 'state-natural-area'
    if (/wildlife (management )?area|\bwma\b|wildlife refuge/.test(name)) return 'state-wildlife-area'
    if (/state forest/.test(name)) return 'state-forest'
    if (/\btrail\b/.test(name)) return 'state-trail'
    if (row.Des_Tp === 'SP' || row.Des_Tp === 'SREC' || /state (park|recreation area|wayside)/.test(name)) return 'state-park'
    return 'other'
  }
  if (row.Mang_Name === 'REG' || row.Mang_Name === 'RWD' || /regional park/.test(name)) return 'regional-park'
  if (row.Mang_Name === 'CNTY') return 'county-park'
  if (row.Mang_Name === 'CITY') return 'city-park'
  return 'other'
}

const slug = (value: string) =>
  value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')

/** One row as a unit of land, or null for a shape that is not owned land. */
export function unitOf(row: PadusRow): LandUnit | null {
  if (row.Category !== 'Fee') return null
  return {
    source: 'padus',
    ref: [row.Mang_Name, row.Des_Tp, row.Unit_Nm].map(slug).filter(Boolean).join('/'),
    name: row.Unit_Nm,
    manager: row.Mang_Name || null,
    land_kind: landKindOf(row),
    access: ACCESS[row.Pub_Access] ?? 'unknown',
    access_by_kind: /default/i.test(row.Access_Src),
    url: PADUS_PAGE,
  }
}

const Answer = z.object({ features: z.array(z.object({ attributes: PadusRow })) })

export interface PadusOptions {
  settings: () => Promise<{ url: string; contact: string }>
  call?: typeof fetch
}

export function padusLandData({ settings, call = (input, init) => fetch(input, init) }: PadusOptions): LandDataSeam {
  const units = async (where: Record<'geometry' | 'geometryType' | 'spatialRel', string>): Promise<LandUnit[]> => {
    const { url, contact } = await settings()
    const query = new URLSearchParams({ ...where, inSR: '4326', where: "Category='Fee'", returnGeometry: 'false', outFields: PADUS_FIELDS.join(','), f: 'json' })
    let body: unknown
    try {
      const response = await call(`${url}/query`, {
        method: 'POST',
        headers: { 'user-agent': userAgent(contact), 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: query.toString(),
        signal: AbortSignal.timeout(PATIENCE_MS),
      })
      body = response.ok ? await response.json() : undefined
    } catch {
      // What went wrong can quote the request, which holds a place's point: say nothing of it.
    }
    // A fault comes back as 200 with an `error` in place of `features`.
    const answer = Answer.safeParse(body)
    if (!answer.success) throw new Error('the land data did not answer')
    return answer.data.features.flatMap(({ attributes }) => unitOf(attributes) ?? [])
  }
  const lonLat = ({ lat, lon }: LatLon) => `${lon.toFixed(6)},${lat.toFixed(6)}`
  return {
    unitsAt: (point) => units({ geometry: lonLat(point), geometryType: 'esriGeometryPoint', spatialRel: 'esriSpatialRelIntersects' }),
    // "Within" is the line within the land, not the land within the line.
    unitsAlong: (from, to) => units({ geometry: `{"paths":[[[${lonLat(from)}],[${lonLat(to)}]]]}`, geometryType: 'esriGeometryPolyline', spatialRel: 'esriSpatialRelWithin' }),
  }
}
