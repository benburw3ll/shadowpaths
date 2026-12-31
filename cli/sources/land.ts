// A state's public land, from the same service the Worker asks about one point (docs/adr/0009,
// decision 9). It is paged into a file in the private folder, one page of the answer to a line.
import { createReadStream } from 'node:fs'
import { appendFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { z } from 'zod'
import type { LatLon } from '../../src/shared/contracts/core.ts'
import { distanceM } from '../../src/worker/core/geo.ts'
import type { LandUnit } from '../../src/worker/seams/land-data/types.ts'
import { PADUS_FIELDS, PadusRow, unitOf } from '../../src/worker/seams/land-data/padus.ts'
import { CommandError } from '../lib/command.ts'
import { type Fetching, ask, kept } from './files.ts'

const PAGE = 2000

const Ring = z.array(z.tuple([z.number(), z.number()]).rest(z.number()))
const Page = z.object({
  /** Set when there is more: a page of big outlines can end before it has all its rows. */
  exceededTransferLimit: z.boolean().optional(),
  properties: z.object({ exceededTransferLimit: z.boolean().optional() }).nullish(),
  features: z.array(
    z.object({
      properties: PadusRow,
      geometry: z.discriminatedUnion('type', [z.object({ type: z.literal('Polygon'), coordinates: z.array(Ring) }), z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(Ring)) })]).nullable(),
    }),
  ),
})

export async function fetchLand(fetching: Fetching, base: string, state: string): Promise<string> {
  return kept(fetching, `padus-${state}.ndjson`, async (part) => {
    for (let offset = 0; ; ) {
      const query = new URLSearchParams({
        where: `State_Nm='${state.toUpperCase()}' AND Category='Fee'`,
        outFields: PADUS_FIELDS.join(','),
        outSR: '4326',
        geometryPrecision: '6',
        resultOffset: String(offset),
        resultRecordCount: String(PAGE),
        f: 'geojson',
      })
      const text = await (await ask(fetching, `${base}/query`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: query.toString() })).text()
      const page = pageOf(text)
      const count = page.features.length
      if (count > 0) await appendFile(part, `${text.replaceAll('\n', ' ')}\n`)
      if (offset === 0 && count === 0) throw new CommandError('The land service has no public land for that state. Nothing was changed.')
      offset += count
      if (count === 0 || (count < PAGE && !page.exceededTransferLimit && !page.properties?.exceededTransferLimit)) return
      fetching.io.out(`${offset} pieces of public land so far.`)
    }
  })
}

function pageOf(text: string): z.infer<typeof Page> {
  try {
    return Page.parse(JSON.parse(text))
  } catch {
    // A fault comes back as 200 with an `error` in place of `features`.
    throw new CommandError('The land service sent something that is not land. Nothing was changed. Try again later.')
  }
}

type Points = readonly LatLon[]

/** One piece of a unit: its outer edge, then the edges of any holes in it. */
export interface Piece {
  unit: LandUnit
  rings: readonly Points[]
  south: number
  north: number
  west: number
  east: number
}

/** A whole unit of land, with all its pieces. */
export interface WholeUnit {
  unit: LandUnit
  pieces: readonly Piece[]
}

const CELL = 0.05
const cellOf = (lat: number, lon: number) => Math.floor(lat / CELL) * 100_000 + Math.floor(lon / CELL)

/** Inside an odd number of edges is on the land: a hole in it is somebody else's. */
function onPiece({ lat, lon }: LatLon, piece: Piece): boolean {
  if (lat < piece.south || lat > piece.north || lon < piece.west || lon > piece.east) return false
  let is = false
  for (const ring of piece.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = [ring[i]!, ring[j]!]
      if (a.lat > lat !== b.lat > lat && lon < ((b.lon - a.lon) * (lat - a.lat)) / (b.lat - a.lat) + a.lon) is = !is
    }
  }
  return is
}

/** All of a state's public land, to ask about any point. */
export class LandIndex {
  readonly units: ReadonlyMap<string, WholeUnit>
  readonly #cells = new Map<number, Piece[]>()

  constructor(land: readonly { unit: LandUnit; polygons: readonly (readonly Points[])[] }[]) {
    const units = new Map<string, { unit: LandUnit; pieces: Piece[] }>()
    for (const { unit, polygons } of land) {
      for (const rings of polygons) {
        const outer = rings[0]
        if (!outer || outer.length < 4) continue
        const [lats, lons] = [outer.map((point) => point.lat), outer.map((point) => point.lon)]
        const least = (values: number[]) => values.reduce((a, b) => Math.min(a, b))
        const most = (values: number[]) => values.reduce((a, b) => Math.max(a, b))
        const piece: Piece = { unit, rings, south: least(lats), north: most(lats), west: least(lons), east: most(lons) }
        // Two rows of one unit can differ in who may enter, and each piece keeps its own row.
        const whole = units.get(unit.ref)
        if (whole) whole.pieces.push(piece)
        else units.set(unit.ref, { unit, pieces: [piece] })
        for (let lat = Math.floor(piece.south / CELL); lat <= Math.floor(piece.north / CELL); lat++) {
          for (let lon = Math.floor(piece.west / CELL); lon <= Math.floor(piece.east / CELL); lon++) {
            const key = lat * 100_000 + lon
            const cell = this.#cells.get(key)
            if (cell) cell.push(piece)
            else this.#cells.set(key, [piece])
          }
        }
      }
    }
    this.units = units
  }

  #piecesAt(point: LatLon): Piece[] {
    return (this.#cells.get(cellOf(point.lat, point.lon)) ?? []).filter((piece) => onPiece(point, piece))
  }

  /** The pieces that may come within so many degrees of a point, by the box round each. */
  piecesBy({ lat, lon }: LatLon, by: number): Piece[] {
    const cells = new Set([-by, by].flatMap((n) => [-by, by].map((e) => cellOf(lat + n, lon + e))))
    const close = [...cells].flatMap((key) => this.#cells.get(key) ?? []).filter((piece) => lat >= piece.south - by && lat <= piece.north + by && lon >= piece.west - by && lon <= piece.east + by)
    return [...new Set(close)]
  }

  unitsAt(point: LatLon): LandUnit[] {
    return [...new Set(this.#piecesAt(point).map(({ unit }) => unit))]
  }

  isOn(ref: string, point: LatLon): boolean {
    return this.#piecesAt(point).some(({ unit }) => unit.ref === ref)
  }

  /** Whether a point is on open public land, or beside it. */
  isByOpenLand(point: LatLon, beside_m = 100): boolean {
    const north = beside_m / distanceM({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) // box:allow
    const east = north / Math.cos((point.lat * Math.PI) / 180)
    return [-1, 0, 1].some((n) => [-1, 0, 1].some((e) => this.unitsAt({ lat: point.lat + n * north, lon: point.lon + e * east }).some(({ access }) => access === 'open')))
  }
}

/** Reads the file line by line, so a big state never has to fit in one string. */
export async function readLand(path: string): Promise<LandIndex> {
  const land: { unit: LandUnit; polygons: Points[][] }[] = []
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    if (line.trim() === '') continue
    for (const { properties, geometry } of pageOf(line).features) {
      const unit = unitOf(properties)
      if (unit === null || geometry === null) continue
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
      land.push({ unit, polygons: polygons.map((rings) => rings.map((ring) => ring.map(([lon, lat]) => ({ lat, lon })))) })
    }
  }
  return new LandIndex(land)
}
