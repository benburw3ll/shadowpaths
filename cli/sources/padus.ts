// The grounder: each named unit of open public land becomes a park, with a park's tags only
// (docs/adr/0004, decision 2). Its pin is where a walk in it starts: by its own parking, not in the
// middle of a forest nobody walks to.
import type { LandKind, LatLon } from '../../src/shared/contracts/core.ts'
import { distanceM } from '../../src/worker/core/geo.ts'
import { frameAt, inside, middleOf, nearestOnLine } from '../../src/worker/features/check/geometry.ts'
import type { MapFeature } from '../../src/worker/seams/map-data/types.ts'
import type { LandIndex, Piece, WholeUnit } from './land.ts'
import type { Skipped, SourceRecord } from './record.ts'

/** Parking just over the edge still serves the land. */
const BESIDE_M = 75
/** Pins that are tried for one park. */
const MOST_PINS = 3

const pointOf = ({ shape }: MapFeature): LatLon => {
  if (shape.type === 'point') return shape.at
  const points = shape.type === 'line' ? shape.along : shape.outline
  const frame = frameAt(points[0]!)
  return frame.latLon(middleOf(points.map(frame.xy)))
}

export function padusRecords({ land, parking, tagOf }: { land: LandIndex; parking: readonly MapFeature[]; tagOf: (kind: LandKind) => string | undefined }): { records: SourceRecord[]; skipped: Skipped } {
  const skipped: Skipped = { nameless: 0, private: 0 }
  // Every lot is asked which land it serves, once: a state has far too many of both to try each pair.
  const startsOn = new Map<string, LatLon[]>()
  for (const lot of parking.map(pointOf)) {
    const served = new Map<string, LatLon>()
    for (const piece of land.piecesBy(lot, BESIDE_M / 80_000)) {
      const pin = served.has(piece.unit.ref) ? null : pinBy(piece, lot, land)
      if (pin) served.set(piece.unit.ref, pin)
    }
    for (const [ref, pin] of served) startsOn.set(ref, [...(startsOn.get(ref) ?? []), pin])
  }
  const records: SourceRecord[] = []
  for (const whole of land.units.values()) {
    const { unit, pieces } = whole
    const tag = tagOf(unit.land_kind)
    if (tag === undefined) continue
    if (pieces.every((piece) => piece.unit.access !== 'open')) skipped.private++
    else if (unit.name === '') skipped.nameless++
    else {
      const middle = middleOfUnit(whole)
      const starts = (startsOn.get(unit.ref) ?? [])
        .map((at) => ({ at, far: distanceM(at, middle) }))
        .sort((a, b) => a.far - b.far)
        .slice(0, MOST_PINS)
        .map(({ at }) => at)
      const [at = middle, ...or_at] = starts
      records.push({ source: 'padus', source_ref: unit.ref, name: unit.name, url: unit.url, at, summary: null, tags: [tag], also: [], was: [], unit: unit.ref, or_at })
    }
  }
  return { records, skipped }
}

/** The biggest piece's middle, or the nearest point of its edge when the middle is outside it. */
function middleOfUnit({ pieces }: WholeUnit): LatLon {
  const biggest = pieces.reduce((a, b) => ((b.north - b.south) * (b.east - b.west) > (a.north - a.south) * (a.east - a.west) ? b : a))
  const frame = frameAt(biggest.rings[0]![0]!)
  const edge = biggest.rings[0]!.map(frame.xy)
  const middle = middleOf(edge)
  return frame.latLon(inside(middle, edge) ? middle : nearestOnLine(middle, edge).at)
}

/** Where one parking spot leads onto the unit: the spot itself, or the nearest point of its edge. */
function pinBy({ unit, rings }: Piece, lot: LatLon, land: LandIndex): LatLon | null {
  if (land.isOn(unit.ref, lot)) return lot
  const frame = frameAt(lot)
  const { at, gap_m } = nearestOnLine({ x: 0, y: 0 }, rings[0]!.map(frame.xy))
  if (gap_m > BESIDE_M) return null
  // A step over the edge, so that the pin is on the land and not on its border.
  const step = 1 + 2 / Math.max(gap_m, 0.1)
  const pin = frame.latLon({ x: at.x * step, y: at.y * step })
  return land.isOn(unit.ref, pin) ? pin : null
}
