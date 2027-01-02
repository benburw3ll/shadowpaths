// One pull: each record a source brings becomes a place, or joins the place it already is, and is
// checked by the same recipe the app runs (docs/adr/0004, decisions 3 to 7). Everything is worked
// out in memory. The database is read once and written in batches, and the pull stops for the day
// before it has written more rows than the owner allows.
import type { LatLon, StateKey } from '../../src/shared/contracts/core.ts'
import { newId } from '../../src/shared/ids.ts'
import { maybeDuplicate } from '../../src/worker/core/duplicates.ts'
import { distanceM } from '../../src/worker/core/geo.ts'
import { type PlaceDraft, createPlace, describePlace, recheckState, seenBy, setFact, tagPlace, writesOf } from '../../src/worker/core/places.ts'
import { type Write, insertRow, updateRow } from '../../src/worker/core/writes.ts'
import { aroundOf } from '../../src/worker/features/check/around.ts'
import type { DogRule } from '../../src/worker/features/check/dogs.ts'
import { nearestOnLine } from '../../src/worker/features/check/geometry.ts'
import type { KindRow } from '../../src/worker/features/check/kinds.ts'
import { type Judged, finish, judge } from '../../src/worker/features/check/recipe.ts'
import { subjectOf, writeFound } from '../../src/worker/features/check/run.ts'
import type { Database } from '../lib/d1.ts'
import type { NearMap } from './extract.ts'
import { isBuiltLine, lineFor } from './kinds.ts'
import type { KnownPlaces, KnownSource } from './known.ts'
import type { LandIndex } from './land.ts'
import { isOldWorks } from './nrhp/index.ts'
import type { SourceRecord } from './record.ts'

export interface BringParts {
  known: KnownPlaces
  land: LandIndex
  map: NearMap
  state: StateKey
  settings: { parking_search_m: number; parking_walk_max_m: number; view_only_max_m: number }
  /** The open map's kinds, which tell what is odd. */
  kinds: readonly KindRow[]
  dogs: readonly DogRule[]
  /** The tags the owner has. */
  tags: ReadonlySet<string>
  /** The moment of this run. */
  at: string
}

export type Outcome = 'new' | 'joined' | 'retired' | 'private' | 'plain'

/** Whose word on where a place is counts more (docs/adr/0004, decision 5). */
const PLACES_IT = ['padus', 'nrhp', 'wikidata', 'osm']
/** A pin that moves less than this has not moved. */
const SAME_PIN_M = 5
/** A park's pin goes to a path this near to its parking. */
const TO_A_PATH_M = 300

/** What the duplicate rules look at. */
const factsOf = ({ source, source_ref, name, at, was, also }: SourceRecord) => ({ name, lat: at.lat, lon: at.lon, refs: [{ source, source_ref }, ...was, ...also] })

/** Where the map has to be read for a record: its pins, and the pin of the place it already is. */
export function pointsOf(record: SourceRecord, known: KnownPlaces): LatLon[] {
  const { lat = null, lon = null } = known.match(factsOf(record))?.entry.draft.place ?? {}
  return [record.at, ...record.or_at, ...(lat === null || lon === null ? [] : [{ lat, lon }])]
}

/** Turns one record into the rows it writes. What it made is in `known` for the records after it. */
export function bring(record: SourceRecord, parts: BringParts): { writes: Write[]; outcome: Outcome; close: boolean } {
  const { known, at, tags } = parts
  const own = { source: record.source, source_ref: record.source_ref }
  const facts = factsOf(record)
  const found = known.match(facts)
  const sources: KnownSource[] = [...(found?.entry.sources ?? [])]
  const sees = (draft: PlaceDraft, row: Omit<KnownSource, 'last_seen_at'>): PlaceDraft => {
    const i = sources.findIndex((known) => known.source === row.source && known.source_ref === row.source_ref)
    const before = i < 0 ? undefined : sources[i]
    sources[i < 0 ? sources.length : i] = { ...row, name: row.name ?? before?.name ?? null, url: row.url ?? before?.url ?? null, last_seen_at: at }
    return seenBy(draft, { ...row, at })
  }
  const done = (draft: PlaceDraft, outcome: Outcome, slugs: Iterable<string>, close = false) => {
    known.put({ stored: { place: draft.place, spots: draft.spots }, place: draft.place, spots: draft.spots, facts: draft.facts, people: draft.people, checks: [], also: [] }, sources, slugs)
    return { writes: writesOf(draft), outcome, close }
  }
  const evidence = { source: record.source, checked_at: at, evidence_url: record.url }

  let draft: PlaceDraft
  let judged: Judged | null = null
  if (found) {
    draft = sees(found.entry.draft, { ...own, name: record.name, url: record.url })
    // A place that was retired stays retired, whoever lists it again.
    if (draft.place.state === 'retired') return done(draft, 'retired', found.entry.tags)
    const best = Math.max(-1, ...found.entry.sources.filter((row) => row.name !== null).map((row) => PLACES_IT.indexOf(row.source)))
    const here = draft.place
    // A better source says where it is, and so does the very record it came from when that moves.
    const better = PLACES_IT.indexOf(record.source) > best || (here.source === record.source && here.source_ref === record.source_ref)
    const moved = here.lat === null || here.lon === null || distanceM({ lat: here.lat, lon: here.lon }, record.at) > SAME_PIN_M
    if (here.lat === null || (better && moved)) draft = setFact(draft, { fact: 'location', value: record.at, ...evidence })
  } else if (record.source === 'nrhp' && !isOldWorks(record.name)) {
    // A listed house or bank is nothing odd, and as an extra it would crowd out what is.
    return { writes: [], outcome: 'plain', close: false }
  } else {
    // The same words the app's own check uses: a place it would retire as private is not brought in.
    const pinned = bestPin(record, parts)
    if (pinned.judged.access.access.value === 'private') return { writes: [], outcome: 'private', close: false }
    judged = pinned.judged
    draft = createPlace({ name: record.name, source: record.source, source_ref: record.source_ref, url: record.url, at_point: pinned.at, at })
    sources.push({ ...own, name: record.name, url: record.url, last_seen_at: at })
  }
  // The address that source gave itself, an article's say, is better than one made from its id.
  for (const { source, source_ref, url } of record.also) draft = sees(draft, { source, source_ref, name: null, url: sources.find((row) => row.source === source && row.source_ref === source_ref)?.url ?? url })

  const had = found?.entry.tags ?? new Set<string>()
  const wanted = record.tags.filter((tag) => !had.has(tag))
  draft = tagPlace(draft, wanted, { source: record.source, at, known: tags }).draft
  const summary = record.summary ?? (draft.place.summary === null ? lineFor(record.tags) : null)
  if (summary !== null) draft = describePlace(draft, { summary }, { source: record.source, at, replaces: isBuiltLine(draft.place.summary) ? draft.place.summary : undefined })

  judged ??= judgeAt(draft, sources, record, parts)
  const facts_found = finish(judged, judged.spots)
  // A new place has its location's evidence already, from the source that brought it.
  draft = writeFound(draft, facts_found, { judged: found ? judged : { ...judged, resolves: false }, spots: judged.spots, at, search_m: parts.settings.parking_search_m })
  draft = recheckState(draft, at)
  const close = !found && known.near(record.at).some((other) => maybeDuplicate(facts, other))
  return done(draft, found ? 'joined' : 'new', [...had, ...wanted.filter((tag) => tags.has(tag))], close)
}

function judgeAt(draft: PlaceDraft, sources: readonly KnownSource[], record: SourceRecord, parts: BringParts): Judged {
  const subject = subjectOf(draft, sources)
  const point = subject.at
  const units = parts.land.unitsAt(point)
  // The unit the record is, or every open one the place stands on.
  const ours = record.unit === null ? units.filter((unit) => unit.access === 'open').map((unit) => unit.ref) : [record.unit]
  const { settings, state, dogs, kinds, land } = parts
  return judge(subject, aroundOf(point, parts.map.near(point)), units, { ...settings, state, dogs, kinds, onUnit: ours.length === 0 ? null : (at) => ours.some((ref) => land.isOn(ref, at)) })
}

/** A record may offer more than one pin: the one with parking a person can walk from and the longest walk. */
function bestPin(record: SourceRecord, parts: BringParts): { at: LatLon; judged: Judged } {
  const pins = [record.at, ...record.or_at].map((at) => (record.unit === null ? at : ontoAPath(at, record.unit, parts)))
  const tried = pins.map((at) => {
    const draft = createPlace({ name: record.name, source: record.source, at_point: at, at: parts.at })
    const judged = judgeAt(draft, [{ source: record.source, source_ref: record.source_ref, name: record.name, url: record.url, last_seen_at: parts.at }], record, parts)
    const found = finish(judged, judged.spots)
    return { at, judged, score: (found.spots.some((spot) => spot.reach !== 'unknown') ? 1e9 : 0) + Number(found.walk_m.value) }
  })
  return tried.reduce((a, b) => (b.score > a.score ? b : a))
}

function ontoAPath(at: LatLon, unit: string, { map, land }: BringParts): LatLon {
  const around = aroundOf(at, map.near(at))
  const here = { x: 0, y: 0 }
  const paths = around.paths.map((path) => nearestOnLine(here, path.pts)).sort((a, b) => a.gap_m - b.gap_m)
  const path = paths.find((path) => path.gap_m <= TO_A_PATH_M && land.isOn(unit, around.frame.latLon(path.at)))
  return path ? around.frame.latLon(path.at) : at
}

// ---------------------------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------------------------

/** Statements in one batch. Each batch lands whole, with the line that says how far the pull is. */
const BATCH = 400

export interface PullRow {
  id: string
  resume_at: string | null
  rows_written: number
  started_at: string
}

/**
 * How far a pull is, as `source_pulls.resume_at` keeps it: the last record written, and what was
 * written on which day. The free plan's limit is a day's, and a pull can be run twice in one. A
 * finished pull keeps the mark of its last day.
 */
interface Mark {
  ref: string
  day: string
  rows: number
}
const markText = ({ ref, day, rows }: Mark) => `${ref} ${day} ${rows}`
function markOf(text: string | null): Mark | null {
  const [, ref, day, rows] = /^(\S+) (\d{4}-\d\d-\d\d) (\d+)$/.exec(text ?? '') ?? []
  return ref === undefined ? null : { ref, day: day!, rows: Number(rows) }
}

/**
 * The rows that pulls wrote on a day, the days being the database's own (UTC). Every pull is asked,
 * the finished ones too: one that began on an earlier day and ended on this one spent part of this
 * day's rows, and its mark says how many.
 */
export async function writtenOn(db: Database, day: string): Promise<number> {
  const { results } = await db.prepare('SELECT resume_at, rows_written, started_at FROM source_pulls').bind().all<Omit<PullRow, 'id'>>()
  return results.reduce((sum, row) => {
    if (row.started_at >= day) return sum + row.rows_written
    const mark = markOf(row.resume_at)
    return sum + (mark?.day === day ? mark.rows : 0)
  }, 0)
}

/** The pull to carry on with: the last one of this source and state, when it did not finish. */
export async function unfinished(db: Database, source: string, state: StateKey): Promise<PullRow | null> {
  const row = await db.prepare('SELECT id, status, resume_at, rows_written, started_at FROM source_pulls WHERE source = ? AND state_key = ? ORDER BY started_at DESC, id DESC LIMIT 1').bind(source, state).first<PullRow & { status: string }>()
  return row && row.status !== 'done' ? row : null
}

/** The records still to do. A mark that is not among them any more starts again from the top. */
export function remaining(records: readonly SourceRecord[], row: PullRow | null): readonly SourceRecord[] {
  const mark = markOf(row?.resume_at ?? null)
  return records.slice(1 + (mark === null ? -1 : records.findIndex((record) => record.source_ref === mark.ref)))
}

export interface PullResult {
  status: 'paused' | 'done'
  counts: Record<Outcome, number>
  /** New places close to another under a different name. */
  close: number
  rows_written: number
  started_at: string
}

/** Statements one place takes, with four spots and a row for each fact. */
const LARGEST = 30
/** Rows for one statement, index rows included, until this run has shown more. */
const ROWS_EACH = 4
/** Under this many rows left, no place is sure to fit. */
export const LEAST_ROWS = (LARGEST + 2) * ROWS_EACH

export async function runPull(db: Database, records: readonly SourceRecord[], parts: BringParts, pull: { source: string; row: PullRow | null; rows_per_day: number; spent_today: number; first: readonly Write[] }): Promise<PullResult> {
  const { at, state } = parts
  const day = at.slice(0, 10)
  const mark = markOf(pull.row?.resume_at ?? null)
  const row: PullRow = pull.row ?? { id: newId(), resume_at: null, rows_written: 0, started_at: at }
  const budget = pull.rows_per_day - pull.spent_today
  // What this pull itself wrote earlier today, so that the mark holds the whole day's.
  const earlier = mark?.day === day ? mark.rows : 0
  const counts: Record<Outcome, number> = { new: 0, joined: 0, retired: 0, private: 0, plain: 0 }
  let [spent, close, rate] = [0, 0, ROWS_EACH]
  let last = mark?.ref ?? null
  const markNow = (more = 0) => (last === null ? null : markText({ ref: last, day, rows: earlier + spent + more }))
  const write = async (writes: readonly Write[]) => {
    const { rows_written } = await db.writeAll(writes)
    spent += rows_written
    return rows_written
  }
  const progress = (changes: { status: 'running' | 'paused' | 'done'; resume_at: string | null; finished_at?: string }) => updateRow('source_pulls', { id: row.id }, { rows_written: row.rows_written + spent, ...changes })

  await write([...(pull.row === null ? [insertRow('source_pulls', { ...row, source: pull.source, state_key: state, status: 'running', finished_at: null })] : []), ...pull.first])

  let pending: Write[] = []
  const flush = async () => {
    if (pending.length === 0) return
    // In the same batch as its places, so the mark can never say more or less than was written.
    const rows = await write([...pending, progress({ status: 'running', resume_at: markNow(Math.ceil(pending.length * rate)) })])
    rate = Math.max(rate, rows / (pending.length + 1))
    pending = []
  }
  /** The next place's own size is only known once it is worked out, so there is room for the largest. */
  const fits = () => spent + (pending.length + LARGEST + 2) * rate <= budget

  let status: PullResult['status'] = 'done'
  // Whatever the limit, a new day brings at least one place, or a pull would never end.
  let one_more = pull.spent_today === 0
  for (const record of remaining(records, pull.row)) {
    if (!one_more && !fits()) await flush()
    if (!one_more && !fits()) {
      status = 'paused'
      break
    }
    one_more = false
    const made = bring(record, parts)
    counts[made.outcome]++
    if (made.close) close++
    if (pending.length + made.writes.length > BATCH) await flush()
    pending.push(...made.writes)
    last = record.source_ref
  }
  await flush()
  // A finished pull keeps its mark, for the count of its last day's rows (`writtenOn`).
  await write([progress(status === 'done' ? { status, resume_at: markNow(), finished_at: at } : { status, resume_at: markNow() })])
  return { status, counts, close, rows_written: row.rows_written + spent, started_at: row.started_at }
}

/** How many places wait and how many can be picked, by tag and by source. Never a name. */
export async function tally(db: Database): Promise<string[]> {
  const counts = async (sql: string) => (await db.prepare(sql).bind().all<{ what: string; candidates: number; checked: number }>()).results.map(({ what, candidates, checked }) => `  ${what.padEnd(12)} ${candidates} candidates, ${checked} checked`)
  const sums = `count(DISTINCT CASE WHEN p.state = 'candidate' THEN p.id END) AS candidates, count(DISTINCT CASE WHEN p.state = 'checked' THEN p.id END) AS checked`
  return [
    'By tag:',
    ...(await counts(`SELECT t.slug AS what, ${sums} FROM tags t JOIN place_tags pt ON pt.tag_slug = t.slug JOIN places p ON p.id = pt.place_id GROUP BY t.slug ORDER BY t.sort`)),
    'By source:',
    ...(await counts(`SELECT ps.source AS what, ${sums} FROM place_sources ps JOIN places p ON p.id = ps.place_id WHERE ps.name IS NOT NULL GROUP BY ps.source ORDER BY ps.source`)),
  ]
}
