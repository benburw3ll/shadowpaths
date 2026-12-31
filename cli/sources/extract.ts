// A state's map, read from its extract: hundreds of megabytes, far too much to hold. So the file is
// read a few times. First the odd things and the parking are picked out, and their shapes put
// together. Then, once the points worth checking are known, everything the check looks at is kept
// for the ground around those points and nowhere else (docs/adr/0004, decision 7).
import type { LatLon } from '../../src/shared/contracts/core.ts'
import { boxAround } from '../../src/worker/core/geo.ts'
import type { MapFeature } from '../../src/worker/seams/map-data/types.ts'
import { shapeOf } from '../../src/worker/seams/map-data/overpass.ts'
import { CommandError } from '../lib/command.ts'

type Tags = Record<string, string>
type Item =
  | { type: 'node'; id: number; lat: number; lon: number; tags?: Tags }
  | { type: 'way'; id: number; refs: number[]; tags?: Tags }
  | { type: 'relation'; id: number; members: { type: string; ref: number; role: string }[]; tags?: Tags }

async function* itemsOf(path: string): AsyncGenerator<Item> {
  const { createOSMStream } = (await import('osm-pbf-parser-node')) as { createOSMStream: (file: string, options: object) => AsyncGenerator<unknown> }
  try {
    for await (const item of createOSMStream(path, { withTags: true, withInfo: false })) {
      // The file's own header comes first, and is none of the three.
      if (typeof item === 'object' && item !== null && 'type' in item) yield item as Item
    }
  } catch {
    throw new CommandError('The map file could not be read. Fetch it again with --fresh.')
  }
}

/** Where each node is. A state's own nodes come in the order of their ids, which makes them quick to find. */
class Nodes {
  readonly #ids: number[] = []
  readonly #lats: number[] = []
  readonly #lons: number[] = []
  #index: Map<number, number> | null = null

  add(id: number, lat: number, lon: number): void {
    // A file in another order is only slower to look things up in.
    if (this.#index === null && this.#ids.length > 0 && id < this.#ids.at(-1)!) this.#index = new Map(this.#ids.map((known, i) => [known, i]))
    this.#index?.set(id, this.#ids.length)
    this.#ids.push(id)
    this.#lats.push(lat)
    this.#lons.push(lon)
  }

  get(id: number): LatLon | undefined {
    const i = this.#index ? (this.#index.get(id) ?? -1) : this.#find(id)
    return i < 0 ? undefined : { lat: this.#lats[i]!, lon: this.#lons[i]! }
  }

  #find(id: number): number {
    let [low, high] = [0, this.#ids.length - 1]
    while (low <= high) {
      const middle = (low + high) >> 1
      const there = this.#ids[middle]!
      if (there === id) return middle
      if (there < id) low = middle + 1
      else high = middle - 1
    }
    return -1
  }
}

const isParking = (tags: Tags) => tags.amenity === 'parking'

/** The rest of what the check looks at: what `overpassQuery()` asks for, in the file's own terms. */
function isRead(type: 'node' | 'way', tags: Tags): boolean {
  if (isParking(tags) || tags.leisure === 'playground' || /^(camp_site|caravan_site|information)$/.test(tags.tourism ?? '')) return true
  if (type === 'node') return tags.highway === 'trailhead' || tags.barrier !== undefined || tags.entrance !== undefined || /^(city|town|village|suburb|neighbourhood)$/.test(tags.place ?? '')
  return (
    (tags.highway !== undefined && !/^(construction|proposed|razed)$/.test(tags.highway) && tags.service !== 'parking_aisle' && !/^(sidewalk|crossing)$/.test(tags.footway ?? '')) ||
    /^(river|canal|stream|tidal_channel)$/.test(tags.waterway ?? '') ||
    /^(water|coastline)$/.test(tags.natural ?? '') ||
    /^(rail|light_rail|narrow_gauge|preserved|subway)$/.test(tags.railway ?? '') ||
    /^(park|nature_reserve)$/.test(tags.leisure ?? '') ||
    /^(protected_area|national_park)$/.test(tags.boundary ?? '') ||
    /^(residential|commercial|retail|military|industrial|quarry)$/.test(tags.landuse ?? '')
  )
}

/** Water drawn as several ways: each of them is a bank. */
const isBigWater = (tags: Tags) => tags.natural === 'water' || tags.waterway === 'riverbank'

/** The ways of an outline joined end to end, as many rings as they make. What does not close is dropped. */
function rings(ways: readonly number[][]): number[][] {
  const left = ways.filter((way) => way.length > 1).map((way) => [...way])
  const closed: number[][] = []
  while (left.length > 0) {
    const ring = left.pop()!
    while (ring[0] !== ring.at(-1)) {
      const at = left.findIndex((way) => way[0] === ring.at(-1) || way.at(-1) === ring.at(-1))
      if (at < 0) break
      const next = left.splice(at, 1)[0]!
      ring.push(...(next[0] === ring.at(-1) ? next : next.reverse()).slice(1))
    }
    if (ring.length > 3 && ring[0] === ring.at(-1)) closed.push(ring)
  }
  return closed
}

/** Everything the check looks at, for the ground around the points it was read for. */
export interface NearMap {
  near(point: LatLon): MapFeature[]
}

export interface Extract {
  /** The features that are odd by the kinds, whole, wherever they are. */
  odd: MapFeature[]
  parking: MapFeature[]
  /** Reads the file once more for the ground within `radius_m` of the points. */
  around(points: readonly LatLon[], radius_m: number): Promise<NearMap>
}

export async function readExtract(path: string, isOdd: (tags: Tags) => boolean): Promise<Extract> {
  const found: MapFeature[] = []
  const shapes: { ref: string; tags: Tags; refs: number[][]; outline: boolean }[] = []
  const joined: { ref: string; tags: Tags; ways: number[] }[] = []
  /** The ways that are a bank of some big water. */
  const banks = new Map<number, string>()

  for await (const item of itemsOf(path)) {
    const { tags } = item
    if (tags === undefined) continue
    const wanted = isOdd(tags) || isParking(tags)
    if (item.type === 'node') {
      if (wanted) found.push({ ref: `node/${item.id}`, tags, shape: { type: 'point', at: { lat: item.lat, lon: item.lon } } })
    } else if (item.type === 'way') {
      if (wanted) shapes.push({ ref: `way/${item.id}`, tags, refs: [item.refs], outline: false })
    } else {
      const ways = item.members.filter((member) => member.type === 'way')
      if (isBigWater(tags)) for (const way of ways) banks.set(way.ref, `relation/${item.id}`)
      if (wanted && tags.type === 'multipolygon') joined.push({ ref: `relation/${item.id}`, tags, ways: ways.filter((way) => way.role !== 'inner').map((way) => way.ref) })
    }
  }

  if (joined.length > 0) {
    // A relation comes after its ways, so they are looked up in a second reading.
    const parts = new Map<number, number[]>(joined.flatMap(({ ways }) => ways.map((way) => [way, []])))
    for await (const item of itemsOf(path)) if (item.type === 'way' && parts.has(item.id)) parts.set(item.id, item.refs)
    for (const { ref, tags, ways } of joined) shapes.push({ ref, tags, refs: rings(ways.map((way) => parts.get(way)!)), outline: true })
  }

  const needed = new Set(shapes.flatMap(({ refs }) => refs.flat()))
  const nodes = new Nodes()
  if (needed.size > 0) for await (const item of itemsOf(path)) if (item.type === 'node' && needed.has(item.id)) nodes.add(item.id, item.lat, item.lon)
  for (const { ref, tags, refs, outline } of shapes) {
    const lines = refs.map((line) => line.flatMap((id) => nodes.get(id) ?? [])).filter((line) => line.length > 1)
    // Of several outlines the longest is the place; the others are its outbuildings.
    const longest = lines.sort((a, b) => b.length - a.length)[0]
    if (longest) found.push({ ref, tags, shape: outline ? { type: 'area', outline: longest } : shapeOf(longest, tags) })
  }

  return {
    odd: found.filter(({ tags }) => isOdd(tags)),
    parking: found.filter(({ tags }) => isParking(tags)),
    around: (points, radius_m) => readAround(path, points, radius_m, { isOdd, banks }),
  }
}

// ---------------------------------------------------------------------------------------------
// The ground around the points
// ---------------------------------------------------------------------------------------------

/** About a kilometre. */
const CELL = 0.01
/** Read this much further out than asked, so a river's bend outside the circle is still joined up. */
const MARGIN_M = 1000

function* cellsOver(south: number, north: number, west: number, east: number): Generator<number> {
  for (let lat = Math.floor(south / CELL); lat <= Math.floor(north / CELL); lat++) for (let lon = Math.floor(west / CELL); lon <= Math.floor(east / CELL); lon++) yield lat * 100_000 + lon
}

function boxOf({ shape }: MapFeature): [south: number, north: number, west: number, east: number] {
  const points = shape.type === 'point' ? [shape.at] : shape.type === 'line' ? shape.along : shape.outline
  let [south, north, west, east] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { lat, lon } of points) [south, north, west, east] = [Math.min(south, lat), Math.max(north, lat), Math.min(west, lon), Math.max(east, lon)]
  return [south, north, west, east]
}

/** Features on a grid, to find those that come near a point. */
export function nearMap(features: readonly MapFeature[], radius_m: number): NearMap {
  const cells = new Map<number, MapFeature[]>()
  const boxes = new Map(features.map((feature) => [feature, boxOf(feature)]))
  for (const [feature, box] of boxes) {
    for (const key of cellsOver(...box)) {
      const cell = cells.get(key)
      if (cell) cell.push(feature)
      else cells.set(key, [feature])
    }
  }
  return {
    near(point) {
      const at = boxAround(point, radius_m)
      const close = new Set<MapFeature>()
      for (const key of cellsOver(at.south, at.north, at.west, at.east)) {
        for (const feature of cells.get(key) ?? []) {
          const [south, north, west, east] = boxes.get(feature)!
          if (south <= at.north && north >= at.south && west <= at.east && east >= at.west) close.add(feature)
        }
      }
      return [...close]
    },
  }
}

async function readAround(path: string, points: readonly LatLon[], radius_m: number, about: { isOdd: (tags: Tags) => boolean; banks: ReadonlyMap<number, string> }): Promise<NearMap> {
  const wanted = new Set<number>()
  for (const point of points) {
    const box = boxAround(point, radius_m + MARGIN_M)
    for (const key of cellsOver(box.south, box.north, box.west, box.east)) wanted.add(key)
  }
  const nodes = new Nodes()
  const features: MapFeature[] = []
  if (points.length > 0) {
    for await (const item of itemsOf(path)) {
      if (item.type === 'node') {
        if (!wanted.has(Math.floor(item.lat / CELL) * 100_000 + Math.floor(item.lon / CELL))) continue
        nodes.add(item.id, item.lat, item.lon)
        if (item.tags && (isRead('node', item.tags) || about.isOdd(item.tags))) features.push({ ref: `node/${item.id}`, tags: item.tags, shape: { type: 'point', at: { lat: item.lat, lon: item.lon } } })
      } else if (item.type === 'way') {
        const own = item.tags && (isRead('way', item.tags) || about.isOdd(item.tags)) ? { ref: `way/${item.id}`, tags: item.tags } : null
        const bank = about.banks.get(item.id)
        if (own === null && bank === undefined) continue
        for (const piece of piecesOf(item.refs, nodes)) {
          if (own) features.push({ ...own, shape: shapeOf(piece, own.tags) })
          if (bank !== undefined) features.push({ ref: bank, tags: { natural: 'water' }, shape: { type: 'line', along: piece } })
        }
      }
    }
  }
  return nearMap(features, radius_m)
}

/** The parts of a way that lie on the ground that was read. */
function piecesOf(refs: readonly number[], nodes: Nodes): LatLon[][] {
  const pieces: LatLon[][] = [[]]
  for (const id of refs) {
    const at = nodes.get(id)
    if (at) pieces.at(-1)!.push(at)
    else if (pieces.at(-1)!.length > 0) pieces.push([])
  }
  return pieces.filter((piece) => piece.length > 1)
}
