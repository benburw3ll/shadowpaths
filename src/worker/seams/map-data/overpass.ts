// The open map around a few points, from the Overpass API: one small query for all of them, sent as a
// POST with a User-Agent (docs/adr/0004, decisions 1 and 7; docs/adr/0009). It is for one place at a
// time and for a dig's finds. A whole state comes from its extract, on the owner's machine.
//
// A busy server answers with a page and not with data, so the status is read before the body.
import { z } from 'zod'
import type { LatLon, RefPoint } from '../../../shared/contracts/core.ts'
import { boxAround } from '../../core/geo.ts'
import type { MapDataSeam, MapFeature } from './types.ts'
import { userAgent } from './user-agent.ts'

const PATIENCE_MS = 40_000

/** How far around a place its own feature is looked for, by any name. */
const NAMED_WITHIN_M = 300

/** What the check reads, from everywhere in the circle. */
const WAYS_AND_NODES = [
  'nw["amenity"="parking"]',
  'way["highway"]["highway"!~"^(construction|proposed|razed)$"]["service"!="parking_aisle"]',
  'node["highway"="trailhead"]',
  'way["waterway"~"^(river|canal|stream|tidal_channel)$"]',
  'way["natural"~"^(water|coastline)$"]',
  'way["railway"~"^(rail|light_rail|narrow_gauge|preserved|subway)$"]',
  'node["barrier"~"^(gate|lift_gate|swing_gate|kissing_gate|entrance|stile)$"]',
  'way["leisure"~"^(park|nature_reserve|playground)$"]',
  'way["boundary"~"^(protected_area|national_park)$"]',
  'way["landuse"~"^(residential|commercial|retail|military|industrial|quarry)$"]',
  'nw["tourism"~"^(camp_site|caravan_site|information)$"]["information"!~"^(board|guidepost|map)$"]',
  'node["place"~"^(city|town|village|suburb|neighbourhood)$"]',
]

/** What may be the place itself: anything with a name, and the odd kinds. */
const NEAR_THE_PIN = ['nw["name"]["highway"!~"."]', 'nw["historic"]', 'nw[~"^(abandoned|disused|ruins)(:.*)?$"~"."]', 'nw["man_made"~"^(chimney|kiln|mineshaft|adit|tower|works)$"]', 'way["railway"~"^(abandoned|disused)$"]']

/** Big areas arrive as relations: only the part of their edge that is in the box is asked for. */
const RELATIONS = ['rel["natural"="water"]', 'rel["leisure"~"^(park|nature_reserve)$"]', 'rel["amenity"="parking"]']

const n = (degrees: number) => degrees.toFixed(6)

export function overpassQuery(points: readonly LatLon[], radius_m: number): string {
  const blocks = points.map((point) => {
    const at = `${n(point.lat)},${n(point.lon)}`
    const box = boxAround(point, radius_m)
    const around = (parts: readonly string[], metres: number) => parts.map((part) => `${part}(around:${Math.round(metres)},${at});`).join('')
    return [
      `(${around(WAYS_AND_NODES, radius_m)}${around(NEAR_THE_PIN, Math.min(radius_m, NAMED_WITHIN_M))});out tags geom;`,
      `(${around(RELATIONS, radius_m)});out tags geom(${n(box.south)},${n(box.west)},${n(box.north)},${n(box.east)});`,
      // The state the point lies in. The count after it says which point the answer belongs to.
      `is_in(${at})->.here;area.here["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"];out tags;out count;`,
    ].join('\n')
  })
  return `[out:json][timeout:25][maxsize:67108864];\n${blocks.join('\n')}`
}

const Point = z.object({ lat: z.number(), lon: z.number() })
/** A part of a line outside the box asked for comes back as null. */
const Line = z.array(Point.nullable())
const Element = z.object({
  type: z.string(),
  id: z.number(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  tags: z.record(z.string(), z.string()).optional(),
  geometry: Line.optional(),
  members: z.array(z.object({ type: z.string(), role: z.string().optional(), geometry: Line.optional() })).optional(),
})
const Answer = z.object({ elements: z.array(Element), remark: z.string().optional() })

const same = (a: LatLon, b: LatLon) => a.lat === b.lat && a.lon === b.lon

/** The unbroken pieces of a line. */
function pieces(line: z.infer<typeof Line>): LatLon[][] {
  const found: LatLon[][] = [[]]
  for (const point of line) {
    if (point === null) found.push([])
    else found.at(-1)!.push(point)
  }
  return found.filter((piece) => piece.length > 1)
}

/** A closed way is an area, unless it is a road or a stream that ends where it began. */
export function shapeOf(points: LatLon[], tags: Readonly<Record<string, string>>): MapFeature['shape'] {
  const closed = points.length > 3 && same(points[0]!, points.at(-1)!)
  const isLine = (tags.highway !== undefined && tags.area !== 'yes') || tags.waterway !== undefined || tags.railway !== undefined || tags.barrier !== undefined
  return closed && !isLine ? { type: 'area', outline: points } : { type: 'line', along: points }
}

export function readOverpass(body: unknown, points: readonly LatLon[]): MapFeature[] {
  const { elements, remark } = Answer.parse(body)
  // A query cut short still answers 200, with what it had: half a map would hide a river.
  if (remark !== undefined && /error|timed? ?out|memory/i.test(remark)) throw new Error('the map was cut short')
  const features = new Map<string, MapFeature>()
  let point = 0
  for (const { type, id, lat, lon, tags = {}, geometry, members } of elements) {
    const ref = `${type}/${id}`
    if (type === 'count') point++
    else if (type === 'area') {
      const at = points[point]
      if (at) features.set(`${ref}@${point}`, { ref, tags, shape: { type: 'point', at } })
    } else if (type === 'node' && lat !== undefined && lon !== undefined) features.set(ref, { ref, tags, shape: { type: 'point', at: { lat, lon } } })
    else if (type === 'way' && geometry) pieces(geometry).forEach((piece, i) => features.set(`${ref}#${i}`, { ref, tags, shape: shapeOf(piece, tags) }))
    else if (type === 'relation') {
      const edges = (members ?? []).filter((member) => member.type === 'way' && member.geometry).flatMap((member) => pieces(member.geometry!))
      edges.forEach((piece, i) => features.set(`${ref}@${point}#${i}`, { ref, tags, shape: shapeOf(piece, tags) }))
    }
  }
  if (point !== points.length) throw new Error('the map was cut short')
  return [...features.values()]
}

export interface OverpassOptions {
  /** The address of the service and a contact, read when a call is made. */
  settings: () => Promise<{ url: string; contact: string }>
  call?: typeof fetch
}

export function overpassMapData({ settings, call = (input, init) => fetch(input, init) }: OverpassOptions): MapDataSeam {
  return {
    async around(points: readonly RefPoint[], radius_m) {
      if (points.length === 0) return []
      const { url, contact } = await settings()
      let body: unknown
      try {
        const response = await call(url, {
          method: 'POST',
          headers: { 'user-agent': userAgent(contact), 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: new URLSearchParams({ data: overpassQuery(points, radius_m) }).toString(),
          signal: AbortSignal.timeout(PATIENCE_MS),
        })
        body = response.ok ? await response.json() : undefined
      } catch {
        // What went wrong can quote the request, which holds a place's point: say nothing of it.
      }
      try {
        return readOverpass(body, points)
      } catch {
        throw new Error('the map did not answer')
      }
    },
  }
}
