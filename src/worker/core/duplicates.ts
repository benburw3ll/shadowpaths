// When two records are one place (docs/adr/0004, decision 4). FROZEN after wave 1.
//
// Three rules, tried in order: the same record of a source, a shared identifier, and near with a
// like name. Anything else stays two places. The rules are pure, so a pull runs them over rows it
// already holds; `findDuplicate()` runs them over the database for one record.
import type { LatLon, PlaceState, RetiredReason } from '../../shared/contracts/core.ts'
import { boxAround, distanceM } from './geo.ts'
import type { Db } from './writes.ts'

/** Two places closer than this with a like name are one. With different names the owner is asked. */
export const NEAR_M = 150

/** Words that say nothing about which place it is. */
const FILLER = new Set(['the', 'a', 'an', 'of', 'at', 'in', 'on', 'and', 'near'])

/** A name as it is compared: no case, accents, punctuation or filler words. */
export function foldName(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  const telling = words.filter((word) => !FILLER.has(word))
  return (telling.length > 0 ? telling : words).join(' ')
}

/** Whether two names are the same once folded. An empty name is like nothing. */
export function likeNames(a: string, b: string): boolean {
  const folded = foldName(a)
  return folded !== '' && folded === foldName(b)
}

/** One source's id for a place: the key of `place_sources`. */
export interface SourceRef {
  source: string
  source_ref: string
}

/** What is known of a record before it is a place, or of a place already in the list. */
export interface DuplicateFacts {
  name: string
  lat: number | null
  lon: number | null
  /**
   * The record's own key first, then every identifier it shares with others: a map feature that
   * names an encyclopedia item, or a register number.
   */
  refs: readonly SourceRef[]
}

export interface KnownPlace extends DuplicateFacts {
  id: string
  state: PlaceState
  retired_reason: RetiredReason | null
  merged_into_id: string | null
}

export type DuplicateRule = 'same-record' | 'shared-identifier' | 'near-and-alike'

const sameRef = (a: SourceRef, b: SourceRef) => a.source === b.source && a.source_ref === b.source_ref
const pointOf = (facts: DuplicateFacts): LatLon | null => (facts.lat === null || facts.lon === null ? null : { lat: facts.lat, lon: facts.lon })

/** Which rule makes these two one place, or null when they stay two. */
export function duplicateRule(record: DuplicateFacts, known: DuplicateFacts): DuplicateRule | null {
  const [own, ...shared] = record.refs
  if (own && known.refs.some((ref) => sameRef(ref, own))) return 'same-record'
  if (shared.some((mine) => known.refs.some((ref) => sameRef(ref, mine)))) return 'shared-identifier'
  if (isNear(record, known) && likeNames(record.name, known.name)) return 'near-and-alike'
  return null
}

function isNear(a: DuplicateFacts, b: DuplicateFacts): boolean {
  const from = pointOf(a)
  const to = pointOf(b)
  return from !== null && to !== null && distanceM(from, to) <= NEAR_M
}

/** Near each other under different names: two places, listed for the owner, who can merge them. */
export function maybeDuplicate(a: DuplicateFacts, b: DuplicateFacts): boolean {
  return isNear(a, b) && !likeNames(a.name, b.name)
}

const RULES: readonly DuplicateRule[] = ['same-record', 'shared-identifier', 'near-and-alike']

/**
 * The place in the list that this record already is, by the first rule that finds one. Retired
 * places count: a record that matches one joins it, and it stays retired. A place that was merged
 * away answers with the one it turned out to be.
 */
export function matchKnown<K extends KnownPlace>(record: DuplicateFacts, known: readonly K[]): { place: K; rule: DuplicateRule } | null {
  let best: { place: K; rule: DuplicateRule } | null = null
  for (const place of known) {
    const rule = duplicateRule(record, place)
    if (rule && (best === null || RULES.indexOf(rule) < RULES.indexOf(best.rule))) best = { place, rule }
  }
  if (best?.place.merged_into_id) {
    const survivor = known.find((place) => place.id === best.place.merged_into_id)
    if (survivor) return { place: survivor, rule: best.rule }
  }
  return best
}

const COLUMNS = 'p.id, p.name, p.lat, p.lon, p.state, p.retired_reason, p.merged_into_id'
type KnownRow = Omit<KnownPlace, 'refs'>

/** `matchKnown()` against the database, for one record. */
export async function findDuplicate(db: Db, record: DuplicateFacts): Promise<{ place: KnownPlace; rule: DuplicateRule } | null> {
  for (const [i, ref] of record.refs.entries()) {
    const row = await db
      .prepare(`SELECT ${COLUMNS} FROM place_sources ps JOIN places p ON p.id = ps.place_id WHERE ps.source = ? AND ps.source_ref = ?`)
      .bind(ref.source, ref.source_ref)
      .first<KnownRow>()
    if (row) return { place: await survivorOf(db, { ...row, refs: [ref] }), rule: i === 0 ? 'same-record' : 'shared-identifier' }
  }
  const point = pointOf(record)
  if (point === null) return null
  const near = await placesNear(db, point, NEAR_M)
  const found = near.filter((place) => likeNames(record.name, place.name)).sort((a, b) => a.distance_m - b.distance_m)[0]
  return found ? { place: await survivorOf(db, found), rule: 'near-and-alike' } : null
}

/** The place this one was merged into, or the place itself. */
async function survivorOf(db: Db, place: KnownPlace): Promise<KnownPlace> {
  if (place.merged_into_id === null) return place
  const row = await db.prepare(`SELECT ${COLUMNS} FROM places p WHERE p.id = ?`).bind(place.merged_into_id).first<KnownRow>()
  return row ? { ...row, refs: place.refs } : place
}

/** Every located place within `metres` of a point, retired ones included, with how far it is. */
export async function placesNear(db: Db, point: LatLon, metres: number): Promise<(KnownPlace & { distance_m: number })[]> {
  const box = boxAround(point, metres)
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM places p WHERE p.lat BETWEEN ? AND ? AND p.lon BETWEEN ? AND ?`)
    .bind(box.south, box.north, box.west, box.east)
    .all<KnownRow & { lat: number; lon: number }>()
  return results
    .map((row) => ({ ...row, refs: [], distance_m: distanceM(point, row) }))
    .filter((place) => place.distance_m <= metres)
    .sort((a, b) => a.distance_m - b.distance_m)
}
