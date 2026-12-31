// Flat geometry around one place. Within a few kilometres the ground is flat enough, so points are
// turned into metres east and north of the place and everything after is plain arithmetic.
import type { LatLon } from '../../../shared/contracts/core.ts'
import { distanceM } from '../../core/geo.ts'

/** Metres east (x) and north (y) of the frame's origin. */
export interface XY {
  x: number
  y: number
}

export interface Frame {
  origin: LatLon
  xy(point: LatLon): XY
  latLon(point: XY): LatLon
}

const NORTH_M = distanceM({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) // box:allow

export function frameAt(origin: LatLon): Frame {
  const east_m = NORTH_M * Math.cos((origin.lat * Math.PI) / 180)
  return {
    origin,
    xy: (point) => ({ x: (point.lon - origin.lon) * east_m, y: (point.lat - origin.lat) * NORTH_M }),
    latLon: (point) => ({ lat: origin.lat + point.y / NORTH_M, lon: origin.lon + point.x / east_m }),
  }
}

/** The square root and not `Math.hypot`, which is many times slower and is called for every segment. */
export const gap = (a: XY, b: XY): number => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y))

/** The point of the segment `a`-`b` nearest to `p`. */
export function nearestOn(p: XY, a: XY, b: XY): XY {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length2 = dx * dx + dy * dy
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2))
  return { x: a.x + t * dx, y: a.y + t * dy }
}

/** The point of a line nearest to `p`, with how far it is. A line of one point is that point. */
export function nearestOnLine(p: XY, line: readonly XY[]): { at: XY; gap_m: number } {
  let best = { at: line[0]!, gap_m: gap(p, line[0]!) }
  for (let i = 1; i < line.length; i++) {
    const at = nearestOn(p, line[i - 1]!, line[i]!)
    const gap_m = gap(p, at)
    if (gap_m < best.gap_m) best = { at, gap_m }
  }
  return best
}

const turn = (a: XY, b: XY, c: XY) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
const within = (a: XY, b: XY, p: XY) => Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y)

/** Whether two segments meet. Touching counts: a line that ends on a river has reached it. */
export function meet(a: XY, b: XY, c: XY, d: XY): boolean {
  const [d1, d2, d3, d4] = [turn(c, d, a), turn(c, d, b), turn(a, b, c), turn(a, b, d)]
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true
  return (d1 === 0 && within(c, d, a)) || (d2 === 0 && within(c, d, b)) || (d3 === 0 && within(a, b, c)) || (d4 === 0 && within(a, b, d))
}

/** Whether a point is inside a closed outline. */
export function inside(p: XY, outline: readonly XY[]): boolean {
  let is = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [a, b] = [outline[i]!, outline[j]!]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) is = !is
  }
  return is
}

/** One number for a point, the same for two points less than a few centimetres apart. */
export const spotKey = (at: XY): number => (Math.round(at.x * 20) + 2 ** 25) * 2 ** 26 + Math.round(at.y * 20) + 2 ** 25

/** Lines cut into their segments and laid on a grid, so that only the ones close by are looked at. */
export class SegmentGrid<T> {
  readonly #cells = new Map<number, { a: XY; b: XY; of: T }[]>()
  readonly #cell_m: number

  constructor(cell_m: number) {
    this.#cell_m = cell_m
  }

  add(a: XY, b: XY, of: T): void {
    const segment = { a, b, of }
    this.#over(a, b, 0, (key) => {
      const cell = this.#cells.get(key)
      if (cell) cell.push(segment)
      else this.#cells.set(key, [segment])
    })
  }

  /** The segments whose own box comes within `margin_m` of the box round `a` and `b`, each once. */
  near(a: XY, b: XY, margin_m: number): { a: XY; b: XY; of: T }[] {
    const [west, east, south, north] = [Math.min(a.x, b.x) - margin_m, Math.max(a.x, b.x) + margin_m, Math.min(a.y, b.y) - margin_m, Math.max(a.y, b.y) + margin_m]
    const found = new Set<{ a: XY; b: XY; of: T }>()
    this.#over(a, b, margin_m, (key) => {
      for (const segment of this.#cells.get(key) ?? []) {
        const { a: c, b: d } = segment
        if (Math.max(c.x, d.x) >= west && Math.min(c.x, d.x) <= east && Math.max(c.y, d.y) >= south && Math.min(c.y, d.y) <= north) found.add(segment)
      }
    })
    return [...found]
  }

  #over(a: XY, b: XY, margin_m: number, visit: (key: number) => void): void {
    const cell = (metres: number) => Math.floor(metres / this.#cell_m)
    const [west, east] = [cell(Math.min(a.x, b.x) - margin_m), cell(Math.max(a.x, b.x) + margin_m)]
    const [south, north] = [cell(Math.min(a.y, b.y) - margin_m), cell(Math.max(a.y, b.y) + margin_m)]
    for (let x = west; x <= east; x++) for (let y = south; y <= north; y++) visit(x * 2 ** 26 + y)
  }
}

export function lengthOf(line: readonly XY[]): number {
  let sum = 0
  for (let i = 1; i < line.length; i++) sum += gap(line[i - 1]!, line[i]!)
  return sum
}

/** A line is looked at in pieces no longer than this to tell which part of it is inside something. */
const PIECE_M = 20

/** The metres of a line whose pieces pass a test at their middle. */
export function lengthWhere(line: readonly XY[], test: (middle: XY) => boolean): number {
  let sum = 0
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!]
    const whole = gap(a, b)
    const pieces = Math.max(1, Math.ceil(whole / PIECE_M))
    for (let n = 0; n < pieces; n++) {
      const t = (n + 0.5) / pieces
      if (test({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) sum += whole / pieces
    }
  }
  return sum
}

/** Whether every point of a straight line passes a test, looked at every few metres and at both ends. */
export function holdsAlong(a: XY, b: XY, test: (at: XY) => boolean): boolean {
  const steps = Math.max(1, Math.ceil(gap(a, b) / PIECE_M))
  for (let n = 0; n <= steps; n++) if (!test({ x: a.x + ((b.x - a.x) * n) / steps, y: a.y + ((b.y - a.y) * n) / steps })) return false
  return true
}

/** The middle of an outline by its corners' box, which is close enough for a pin on a parking lot. */
export function middleOf(points: readonly XY[]): XY {
  let [west, east, south, north] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, y } of points) {
    west = Math.min(west, x)
    east = Math.max(east, x)
    south = Math.min(south, y)
    north = Math.max(north, y)
  }
  return { x: (west + east) / 2, y: (south + north) / 2 }
}
