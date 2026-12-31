// What a seed's records become (docs/adr/0003, decisions 7 and 9). The rules are pure over rows read
// in a few large queries, and `loadSeed()` writes what they answer. It says how many, never which.
import { newId } from '../../src/shared/ids.ts'
import type { SeedRecord } from '../../src/shared/contracts/seed.ts'
import { type KnownPlace, foldName, matchKnown } from '../../src/worker/core/duplicates.ts'
import { type PlaceDraft, type PlaceRow, createPlace, draftOf, recheckState, retire, seenBy, tagPlace, writesOf } from '../../src/worker/core/places.ts'
import { type Write, insertRow } from '../../src/worker/core/writes.ts'
import type { Database } from '../lib/d1.ts'

/** What is in the database already that a seed could meet. */
export interface KnownRows {
  /** The refs of the seed's records that were loaded before, wherever a merge has moved them. */
  refs: ReadonlySet<string>
  /** How many walks from a seed carry each memo. */
  memos: ReadonlyMap<string, number>
  /** The tags that have a row. */
  tags: ReadonlySet<string>
  /** Every place that has a location. Needed only when a record has one. */
  located: readonly PlaceRow[]
}

export interface SeedCounts {
  places: number
  /** Records whose place was in the list from another source: the seed joins it. */
  joined: number
  /** Records an earlier load brought in. */
  already: number
  walks: number
  walks_without_place: number
  ratings: number
  /** Places rated never again, which are retired as they come in. */
  retired: number
  /** Added places with no location yet. */
  unlocated: number
  tags_dropped: number
  /** Records that carry a name another record has too. Each stays a place of its own. */
  same_name: number
}

export interface SeedPlan {
  counts: SeedCounts
  /** The writes of each record or place, which belong in one transaction. */
  groups: Write[][]
}

/** What loading these records would write, and how many of each. It reads and writes nothing. */
export function planSeed(records: readonly SeedRecord[], known: KnownRows, at: string): SeedPlan {
  const counts: SeedCounts = { places: 0, joined: 0, already: 0, walks: 0, walks_without_place: 0, ratings: 0, retired: 0, unlocated: 0, tags_dropped: 0, same_name: 0 }
  const groups: Write[][] = []
  const memosLeft = new Map(known.memos)
  /** The places this load touches, by id: several records can be one place. */
  const drafts = new Map<string, PlaceDraft>()
  const located = new LocatedPlaces(known.located)

  const walkWrites = (record: SeedRecord, placeId: string | null): Write[] => {
    const id = newId()
    const writes = [insertRow('walks', { id, place_id: placeId, parking_spot_id: null, walked_on: record.walked_on ?? null, origin: 'seed', memo: record.memo ?? null, created_at: at })]
    if (record.rating !== undefined) {
      writes.push(insertRow('cards', { walk_id: id, rating: record.rating, created_at: at, updated_at: at }))
      counts.ratings++
    }
    return writes
  }

  for (const record of records) {
    const { name, ref } = record
    if (name === undefined) {
      const memo = record.memo!
      const before = memosLeft.get(memo) ?? 0
      if (before > 0) {
        memosLeft.set(memo, before - 1)
        counts.already++
        continue
      }
      groups.push(walkWrites(record, null))
      counts.walks_without_place++
      continue
    }
    if (known.refs.has(ref)) {
      counts.already++
      continue
    }

    const point = record.lat === undefined || record.lon === undefined ? null : { lat: record.lat, lon: record.lon }
    const same = point && located.find({ name, ...point, refs: [{ source: 'seed', source_ref: ref }] })
    let draft: PlaceDraft
    if (same) {
      draft = seenBy(drafts.get(same.id) ?? draftOf({ place: same, spots: [], checks: [] }), { source: 'seed', source_ref: ref, name, at })
      counts.joined++
    } else {
      draft = recheckState(createPlace({ name, summary: record.summary, source: 'seed', source_ref: ref, at_point: point, at }), at)
      located.add(draft.place)
      counts.places++
      if (!point) counts.unlocated++
    }
    const tagged = tagPlace(draft, record.tags, { source: 'seed', at, known: known.tags })
    draft = tagged.draft
    counts.tags_dropped += tagged.dropped
    if (record.walked === 'yes') {
      draft = { ...draft, also: [...draft.also, ...walkWrites(record, draft.place.id)] }
      counts.walks++
    }
    if (record.rating === 'never-again' && draft.place.state !== 'retired') {
      draft = retire(draft, 'never-again', { source: 'seed', checked_at: at })
      counts.retired++
    }
    drafts.set(draft.place.id, draft)
  }

  const names = new Map<string, number>()
  for (const { name } of records) if (name !== undefined) names.set(foldName(name), (names.get(foldName(name)) ?? 0) + 1)
  counts.same_name = [...names.values()].filter((n) => n > 1).reduce((sum, n) => sum + n, 0)

  return { counts, groups: [...[...drafts.values()].map(writesOf), ...groups] }
}

/** Located places by name, so that a long seed is not measured against every place there is. */
class LocatedPlaces {
  readonly #byId = new Map<string, PlaceRow>()
  readonly #byName = new Map<string, (KnownPlace & { row: PlaceRow })[]>()

  constructor(rows: readonly PlaceRow[]) {
    for (const row of rows) this.add(row)
  }

  add(row: PlaceRow): void {
    if (row.lat === null) return
    this.#byId.set(row.id, row)
    const name = foldName(row.name)
    this.#byName.set(name, [...(this.#byName.get(name) ?? []), { ...row, refs: [], row }])
  }

  /** The place in the list that this record is, or the one that place turned out to be. */
  find(record: Parameters<typeof matchKnown>[0]): PlaceRow | null {
    const match = matchKnown(record, this.#byName.get(foldName(record.name)) ?? [])
    if (match === null) return null
    const into = match.place.merged_into_id
    return (into === null ? undefined : this.#byId.get(into)) ?? match.place.row
  }
}

/** Reads what the plan needs: three small queries, and the located places when a record has a point. */
export async function readKnown(db: Database, records: readonly SeedRecord[]): Promise<KnownRows> {
  const refs = await db.prepare(`SELECT source_ref FROM place_sources WHERE source = 'seed'`).bind().all<{ source_ref: string }>()
  const memos = await db.prepare(`SELECT memo, count(*) AS n FROM walks WHERE origin = 'seed' AND memo IS NOT NULL GROUP BY memo`).bind().all<{ memo: string; n: number }>()
  const tags = await db.prepare('SELECT slug FROM tags').bind().all<{ slug: string }>()
  const located = records.some((record) => record.name !== undefined && record.lat !== undefined) ? await db.prepare('SELECT * FROM places WHERE lat IS NOT NULL').bind().all<PlaceRow>() : { results: [] }
  return {
    refs: new Set(refs.results.map((row) => row.source_ref)),
    memos: new Map(memos.results.map((row) => [row.memo, row.n])),
    tags: new Set(tags.results.map((row) => row.slug)),
    located: located.results,
  }
}

/** Statements that land together: as many as one batch of the database holds (cli/lib). */
const TOGETHER = { local: 500, hosted: 5_000 } as const

/**
 * Loads checked records. A record lands whole or not at all, so a load that is cut off can be run
 * again. With `dry_run` it reads, counts and writes nothing.
 */
export async function loadSeed(db: Database, records: readonly SeedRecord[], options: { at: string; dry_run?: boolean }): Promise<SeedCounts> {
  const { counts, groups } = planSeed(records, await readKnown(db, records), options.at)
  if (options.dry_run) return counts
  const most = TOGETHER[db.where]
  let batch: Write[] = []
  for (const group of groups) {
    if (batch.length > 0 && batch.length + group.length > most) {
      await db.writeAll(batch)
      batch = []
    }
    batch.push(...group)
  }
  if (batch.length > 0) await db.writeAll(batch)
  return counts
}
