// What the sources would hold about the invented state `zz`: its map, as features and as an extract,
// and its public land, as pages of the land service's answer. Every id is negative or all zeros, so
// none of them names a real thing. For tests only.
import type { LatLon } from '../../src/shared/contracts/core.ts'
import type { MapFeature } from '../../src/worker/seams/map-data/types.ts'
import { type At, at } from '../check/scene.ts'
import { extractOf } from './pbf.ts'

const MILL: LatLon = { lat: 30.563, lon: -39.412 }
const KILN: LatLon = { lat: 30.47, lon: -39.15 }
const LINE: LatLon = { lat: 30.4, lon: -39.6 }
const STATE_PARK: LatLon = { lat: 30.76, lon: -39.21 }
const COUNTY_PARK: LatLon = { lat: 30.59, lon: -39.63 }
const DEPOT: LatLon = { lat: 30.7, lon: -39.9 }
const ELEVATOR: LatLon = { lat: 30.624, lon: -39.305 }
const OLD_KILN: LatLon = { lat: 30.2, lon: -39.2 }

type Tags = Record<string, string>
const node = (from: LatLon, id: number, where: At, tags: Tags): MapFeature => ({ ref: `node/-${id}`, tags, shape: { type: 'point', at: at(where, from) } })
const way = (from: LatLon, id: number, tags: Tags, ...along: At[]): MapFeature => ({ ref: `way/-${id}`, tags, shape: { type: 'line', along: along.map((point) => at(point, from)) } })

const TRAIL = { railway: 'abandoned', highway: 'path', foot: 'designated', name: 'Sample Line' }

export const zzMap: readonly MapFeature[] = [
  // Example Mill Ruins, in a state forest: a pull-off on this side of the stream, a lot on the other.
  node(MILL, 1, [0, 0], { historic: 'ruins', name: 'Example Mill Ruins', dog: 'leashed', wikidata: 'Q0001', 'ref:nrhp': '00000004' }),
  node(MILL, 2, [-95, -70], { amenity: 'parking', parking: 'layby', surface: 'gravel' }),
  way(MILL, 3, { highway: 'path' }, [-95, -70], [-60, -50], [-55, 10], [0, 0]),
  node(MILL, 4, [-60, -50], { barrier: 'entrance' }),
  node(MILL, 5, [40, 90], { amenity: 'parking' }),
  way(MILL, 6, { waterway: 'stream' }, [-880, 445], [920, -355]),
  way(MILL, 7, { highway: 'path' }, [0, 0], [-300, -100], [0, -200]),
  // The same ruins, put on the map a second time.
  node(MILL, 9, [-60, 20], { historic: 'ruins', name: 'The Example Mill Ruins' }),
  // A ruin nobody has named.
  node(MILL, 8, [-500, -500], { historic: 'ruins' }),
  // Somebody's own kiln, on somebody's own land.
  node(KILN, 20, [0, 0], { man_made: 'kiln', name: 'Example Private Kiln', access: 'private' }),
  // One old rail line, cut in three by the map, with two places to park eight kilometres apart.
  way(LINE, 30, TRAIL, [0, 0], [0, 2000], [0, 4000]),
  way(LINE, 31, TRAIL, [0, 4010], [0, 6000], [0, 8000]),
  way(LINE, 32, TRAIL, [0, 8010], [0, 9000], [0, 12000]),
  node(LINE, 33, [30, 500], { amenity: 'parking' }),
  node(LINE, 34, [-40, 9000], { amenity: 'parking' }),
  // A state park with a lot and a loop, and a county park whose lot is just over the edge.
  node(STATE_PARK, 40, [600, 500], { amenity: 'parking' }),
  way(STATE_PARK, 41, { highway: 'path' }, [600, 520], [900, 900], [300, 900], [600, 520]),
  node(COUNTY_PARK, 42, [0, 340], { amenity: 'parking' }),
  way(COUNTY_PARK, 43, { highway: 'footway' }, [0, 330], [0, 0]),
  // The street by the grain elevator, with room to park on the far side. The elevator is not on the map.
  way(ELEVATOR, 60, { highway: 'residential' }, [-30, -500], [-30, 500]),
  node(ELEVATOR, 61, [-40, 0], { amenity: 'parking', parking: 'street_side' }),
]

/** The state's extract, as the file a pull reads. */
export const zzExtract = (features: readonly MapFeature[] = zzMap): Buffer => extractOf(features)

interface Unit {
  at: LatLon
  metres: number
  name: string
  access?: string
  type?: string
  manager?: string
  kind?: string
}

const UNITS: readonly Unit[] = [
  { at: MILL, metres: 1000, name: 'Example State Forest', kind: 'SRMA' },
  { at: STATE_PARK, metres: 1500, name: 'Fixture State Park', kind: 'SP' },
  { at: COUNTY_PARK, metres: 300, name: 'Demo County Park', type: 'LOC', manager: 'CNTY' },
  { at: DEPOT, metres: 200, name: 'Sample State Forest Depot', access: 'XA' },
  { at: DEPOT, metres: 100, name: '', type: 'LOC', manager: 'CITY' },
]

/** One page of the land service's answer, in its own words. */
export function landPage(units: readonly Unit[] = UNITS): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: units.map(({ at: from, metres: m, name, access = 'OA', type = 'STAT', manager = 'SDNR', kind = 'LP' }) => ({
      type: 'Feature',
      properties: { Unit_Nm: name, Pub_Access: access, Access_Src: 'GAP - Default', Mang_Type: type, Mang_Name: manager, Des_Tp: kind, Category: 'Fee' },
      geometry: { type: 'Polygon', coordinates: [([[-m, -m], [-m, m], [m, m], [m, -m], [-m, -m]] as At[]).map((corner) => at(corner, from)).map(({ lat, lon }) => [lon, lat])] },
    })),
  })
}

/** What Wikidata answers for one kind of place. Only the ruins and the lime kilns have any. */
export function itemsAnswer(kind: string): string {
  const uri = (value: string) => ({ type: 'uri', value })
  const text = (value: string) => ({ type: 'literal', value })
  const item = (id: string, name: string, where: LatLon, more: object = {}) => ({ item: uri(`http://www.wikidata.org/entity/${id}`), itemLabel: text(name), point: text(`Point(${where.lon} ${where.lat})`), ...more })
  const bindings =
    kind === 'Q109607'
      ? [
          item('Q0001', 'Example Mill', at([200, 0], MILL), { itemDescription: text('ruined flour mill by a stream'), article: uri('https://en.wikipedia.org/wiki/Example_Mill_Ruins') }),
          // An item nobody has named answers with its id.
          item('Q0003', 'Q0003', at([3000, 0], MILL)),
        ]
      : kind === 'Q59772'
        ? [item('Q0002', 'Sample Lime Kiln', OLD_KILN, { listing: text('00000002') })]
        : []
  return JSON.stringify({ head: { vars: [] }, results: { bindings } })
}

/**
 * The register's rows: the elevator, the kiln under another name and a street away, a house beside the
 * elevator's street, and the mill under a name that says nothing of a mill. Then two that are old
 * works by their names and still must stay out: a depot taken off the register, and a bridge that is gone.
 */
export const listingsPage = (): string =>
  JSON.stringify({
    type: 'FeatureCollection',
    features: (
      [
        ['00000001', 'Mockford Grain Elevator', ELEVATOR, 'Listed', 'True'],
        ['00000002', 'Kiln, Sample', at([400, 0], OLD_KILN), 'Listed', 'Unknown'],
        ['00000003', 'Sample House', at([0, 300], ELEVATOR), 'Listed', 'True'],
        ['00000004', 'Example Company Site', MILL, 'Listed', null],
        ['00000005', 'Delisted Sample Depot', at([0, 900], ELEVATOR), 'Removed', 'Unknown'],
        ['00000006', 'Fallen Sample Bridge', at([0, 1500], ELEVATOR), 'Listed', 'False'],
      ] as const
    ).map(([number, name, { lat, lon }, status, extant]) => ({ type: 'Feature', properties: { NRIS_Refnum: number, RESNAME: name, STATUS: status, IS_EXTANT: extant }, geometry: { type: 'Point', coordinates: [lon, lat] } })),
  })
