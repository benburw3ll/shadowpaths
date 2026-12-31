// The finder: the odd things on a state's map (docs/adr/0004, decision 3). A thing comes in when it
// is one of the kinds, has a name from a source, and is not marked private on private land. A line
// becomes a place at its way in, and one place for each when they are more than 5 km apart.
import type { LatLon } from '../../src/shared/contracts/core.ts'
import { foldName } from '../../src/worker/core/duplicates.ts'
import { distanceM } from '../../src/worker/core/geo.ts'
import { mapPage, saysPrivate } from '../../src/worker/features/check/around.ts'
import { type XY, frameAt, gap, inside, middleOf, nearestOnLine } from '../../src/worker/features/check/geometry.ts'
import { type KindRow, kindsOf } from '../../src/worker/features/check/kinds.ts'
import type { MapFeature } from '../../src/worker/seams/map-data/types.ts'
import type { LandIndex } from './land.ts'
import type { Skipped, SourceRecord } from './record.ts'

/** Ways in further apart than this are different walks on one line. */
const APART_M = 5000
/** Pieces of a line this near to each other, under one name, are one line. */
const SAME_LINE_M = 2000

/** Its own name, or the title of the encyclopedia article the map ties to it. Never one made up. */
export function nameOf(tags: Readonly<Record<string, string>>): string | null {
  const title = /^[a-z-]{2,}:(.+)$/.exec(tags.wikipedia ?? '')?.[1]?.split('#')[0]
  return tags.name?.trim() || title?.trim() || null
}

/** What the map says other sources call this thing. */
function alsoOf(tags: Readonly<Record<string, string>>): SourceRecord['also'] {
  const item = /^Q\d+$/.exec(tags.wikidata ?? '')?.[0]
  const listing = /^\d{8,9}$/.exec(tags['ref:nrhp'] ?? '')?.[0]
  return [...(item ? [{ source: 'wikidata', source_ref: item, url: `https://www.wikidata.org/wiki/${item}` }] : []), ...(listing ? [{ source: 'nrhp', source_ref: listing, url: null }] : [])]
}

/** The middle of an area, or the point of its edge nearest to that when the middle is outside it. */
function pinOf({ shape }: MapFeature): LatLon {
  if (shape.type === 'point') return shape.at
  const points = shape.type === 'line' ? shape.along : shape.outline
  const frame = frameAt(points[0]!)
  const line = points.map(frame.xy)
  const middle = middleOf(line)
  return frame.latLon(shape.type === 'area' && inside(middle, line) ? middle : nearestOnLine(middle, line).at)
}

export interface OsmParts {
  odd: readonly MapFeature[]
  parking: readonly MapFeature[]
  kinds: readonly KindRow[]
  land: LandIndex
  parking_search_m: number
}

export function osmRecords({ odd, parking, kinds, land, parking_search_m }: OsmParts): { records: SourceRecord[]; skipped: Skipped } {
  const skipped: Skipped = { nameless: 0, private: 0 }
  const records: SourceRecord[] = []
  const lines = new Map<string, MapFeature[]>()
  const recordOf = (feature: MapFeature, name: string, at: LatLon, more: Partial<SourceRecord> = {}): SourceRecord => ({
    source: 'osm',
    source_ref: feature.ref,
    name,
    url: mapPage(feature.ref),
    at,
    summary: null,
    tags: [...new Set(kindsOf(feature.tags, kinds).map(({ tag_slug }) => tag_slug))],
    also: alsoOf(feature.tags),
    was: [],
    unit: null,
    or_at: [],
    ...more,
  })
  /** Marked private and on no public land: it is somebody's own. */
  const isPrivate = (feature: MapFeature, at: LatLon) => saysPrivate(feature.tags) && land.unitsAt(at).length === 0

  for (const feature of odd) {
    const name = nameOf(feature.tags)
    const at = pinOf(feature)
    if (name === null) skipped.nameless++
    else if (isPrivate(feature, at)) skipped.private++
    else if (feature.shape.type !== 'line') records.push(recordOf(feature, name, at))
    else {
      const same = lines.get(foldName(name))
      if (same) same.push(feature)
      else lines.set(foldName(name), [feature])
    }
  }

  const lots = parking.filter((lot) => !saysPrivate(lot.tags)).map(pinOf)
  for (const line of [...lines.values()].flatMap(wholeLines)) {
    const ways = waysIn(line, lots, parking_search_m)
    const own = new Set(ways.map(({ feature }) => feature.ref))
    // The rest of the line's ids: where it was brought in before, if its way in has moved.
    const was = line.map(({ ref }) => ref).filter((ref) => !own.has(ref))
    const used = new Map<string, number>()
    ways.forEach(({ feature, at }, i) => {
      const nth = (used.get(feature.ref) ?? 0) + 1
      used.set(feature.ref, nth)
      const tags = [...new Set(line.flatMap((way) => kindsOf(way.tags, kinds).map(({ tag_slug }) => tag_slug)))]
      records.push(
        recordOf(feature, nameOf(feature.tags)!, at, {
          tags,
          // Two ways in on one long way of the map: the second has the way's id and its number.
          source_ref: nth === 1 ? feature.ref : `${feature.ref}/${nth}`,
          // An encyclopedia's item is the whole line, so only one of its places can be it.
          also: i === 0 ? line.flatMap((way) => alsoOf(way.tags)).filter((ref, n, all) => all.findIndex((other) => other.source === ref.source && other.source_ref === ref.source_ref) === n) : [],
          was: i === 0 ? was.map((source_ref) => ({ source: 'osm', source_ref })) : [],
        }),
      )
    })
  }
  return { records, skipped }
}

const alongOf = ({ shape }: MapFeature): readonly LatLon[] => (shape.type === 'line' ? shape.along : [])

/** The pieces of one name, put together into the lines they are: the map cuts a rail bed at every road. */
function wholeLines(pieces: readonly MapFeature[]): MapFeature[][] {
  const lines: MapFeature[][] = []
  const waiting = [...pieces]
  const ends = (piece: MapFeature) => [alongOf(piece)[0]!, alongOf(piece).at(-1)!]
  while (waiting.length > 0) {
    const line = [waiting.shift()!]
    for (let i = 0; i < line.length; i++) {
      for (let j = waiting.length - 1; j >= 0; j--) {
        if (ends(line[i]!).some((a) => ends(waiting[j]!).some((b) => distanceM(a, b) <= SAME_LINE_M))) line.push(...waiting.splice(j, 1))
      }
    }
    lines.push(line)
  }
  return lines
}

/** Where the line is walked from: by the parking nearest to it, or its middle when it has none. */
function waysIn(line: readonly MapFeature[], lots: readonly LatLon[], search_m: number): { feature: MapFeature; at: LatLon }[] {
  const frame = frameAt(alongOf(line[0]!)[0]!)
  const shapes = line.map((feature) => ({ feature, pts: alongOf(feature).map(frame.xy) }))
  const all = shapes.flatMap(({ pts }) => pts)
  const bounds = { west: Math.min(...all.map(({ x }) => x)) - search_m, east: Math.max(...all.map(({ x }) => x)) + search_m, south: Math.min(...all.map(({ y }) => y)) - search_m, north: Math.max(...all.map(({ y }) => y)) + search_m }
  const nearest = (to: XY) => shapes.map(({ feature, pts }) => ({ feature, ...nearestOnLine(to, pts) })).reduce((a, b) => (b.gap_m < a.gap_m ? b : a))
  const found = lots
    .map(frame.xy)
    .filter(({ x, y }) => x >= bounds.west && x <= bounds.east && y >= bounds.south && y <= bounds.north)
    .map(nearest)
    .filter(({ gap_m }) => gap_m <= search_m)
    .sort((a, b) => a.gap_m - b.gap_m)
  const chosen: typeof found = []
  for (const way of found) if (chosen.every(({ at }) => gap(at, way.at) > APART_M)) chosen.push(way)
  if (chosen.length === 0) chosen.push(nearest(middleOf(all)))
  return chosen.map(({ feature, at }) => ({ feature, at: frame.latLon(at) }))
}
