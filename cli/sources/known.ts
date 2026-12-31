// Every place already in the list, read once in a few large queries, so that a pull never asks the
// database about one place at a time. What the pull itself brings is added as it goes, so two
// records of one place meet even in the same run.
import { type DuplicateFacts, type DuplicateRule, type KnownPlace, type SourceRef, matchKnown } from '../../src/worker/core/duplicates.ts'
import type { LatLon } from '../../src/shared/contracts/core.ts'
import { type CheckRow, type PeopleAnswer, type PlaceDraft, type PlaceRow, type SpotRow, draftOf } from '../../src/worker/core/places.ts'
import type { Db } from '../../src/worker/core/writes.ts'

/** What one source has on record for a place. */
export interface KnownSource extends SourceRef {
  name: string | null
  url: string | null
  last_seen_at: string
}

interface Entry {
  draft: PlaceDraft
  sources: KnownSource[]
  tags: Set<string>
}

const CELL = 0.01
const cellOf = (lat: number, lon: number) => Math.floor(lat / CELL) * 100_000 + Math.floor(lon / CELL)
const keyOf = ({ source, source_ref }: SourceRef) => `${source} ${source_ref}`

function byPlace<R extends { place_id: string }>(rows: readonly R[]): Map<string, R[]> {
  const map = new Map<string, R[]>()
  for (const row of rows) {
    const list = map.get(row.place_id)
    if (list) list.push(row)
    else map.set(row.place_id, [row])
  }
  return map
}

export class KnownPlaces {
  readonly #entries = new Map<string, Entry>()
  readonly #byRef = new Map<string, string>()
  readonly #cells = new Map<number, Set<string>>()

  static async read(db: Db): Promise<KnownPlaces> {
    const all = async <R>(sql: string) => (await db.prepare(sql).bind().all<R>()).results
    const places = await all<PlaceRow>('SELECT * FROM places')
    const spots = byPlace(await all<SpotRow>('SELECT * FROM parking_spots ORDER BY created_at, id'))
    const checks = byPlace(await all<Pick<CheckRow, 'fact' | 'source'> & { place_id: string }>('SELECT DISTINCT place_id, fact, source FROM checks'))
    const sources = byPlace(await all<KnownSource & { place_id: string }>('SELECT place_id, source, source_ref, name, url, last_seen_at FROM place_sources'))
    const tags = byPlace(await all<{ place_id: string; tag_slug: string }>('SELECT place_id, tag_slug FROM place_tags'))
    const people = byPlace(await all<PeopleAnswer & { place_id: string }>('SELECT w.place_id, c.people, w.walked_on, w.created_at FROM cards c JOIN walks w ON w.id = c.walk_id WHERE w.place_id IS NOT NULL AND c.people IS NOT NULL'))
    const known = new KnownPlaces()
    for (const place of places) {
      const { id } = place
      known.put(
        draftOf({ place, spots: spots.get(id) ?? [], checks: checks.get(id) ?? [], people: people.get(id) }),
        sources.get(id) ?? [],
        (tags.get(id) ?? []).map(({ tag_slug }) => tag_slug),
      )
    }
    return known
  }

  put(draft: PlaceDraft, sources: readonly KnownSource[], tags: Iterable<string>): void {
    const { id, lat, lon } = draft.place
    this.#entries.set(id, { draft, sources: [...sources], tags: new Set(tags) })
    for (const ref of sources) this.#byRef.set(keyOf(ref), id)
    if (lat === null || lon === null) return
    const cell = this.#cells.get(cellOf(lat, lon))
    if (cell) cell.add(id)
    else this.#cells.set(cellOf(lat, lon), new Set([id]))
  }

  get(id: string): Entry | undefined {
    return this.#entries.get(id)
  }

  #close(point: LatLon): Entry[] {
    const close: Entry[] = []
    for (const n of [-1, 0, 1]) for (const e of [-1, 0, 1]) for (const id of this.#cells.get(cellOf(point.lat + n * CELL, point.lon + e * CELL)) ?? []) close.push(this.#entries.get(id)!)
    return close
  }

  /** The places about a point, a kilometre or so each way, retired ones left out. */
  near(point: LatLon): DuplicateFacts[] {
    return this.#close(point).filter(({ draft }) => draft.place.state !== 'retired').map(({ draft, sources }) => ({ name: draft.place.name, lat: draft.place.lat, lon: draft.place.lon, refs: sources }))
  }

  /** The place a record already is, by the three rules, looking only at those that can be it. */
  match(record: DuplicateFacts): { entry: Entry; rule: DuplicateRule } | null {
    const ids = new Set(record.refs.flatMap((ref) => this.#byRef.get(keyOf(ref)) ?? []))
    if (record.lat !== null && record.lon !== null) for (const { draft } of this.#close({ lat: record.lat, lon: record.lon })) ids.add(draft.place.id)
    for (const id of [...ids]) {
      const into = this.#entries.get(id)?.draft.place.merged_into_id
      if (into) ids.add(into)
    }
    // Two records are alike when their own names are, so a place answers to what each source calls it.
    const close: KnownPlace[] = [...ids].flatMap((id) => {
      const entry = this.#entries.get(id)
      if (!entry) return []
      const names = new Set([entry.draft.place.name, ...entry.sources.flatMap(({ name }) => name ?? [])])
      return [...names].map((name) => ({ ...entry.draft.place, name, refs: entry.sources }))
    })
    const found = matchKnown(record, close)
    return found && { entry: this.#entries.get(found.place.id)!, rule: found.rule }
  }

  /** Places a source once had and did not bring this time, inside the box this pull covered. */
  unseen(source: string, since: string, box: { south: number; north: number; west: number; east: number }): number {
    let count = 0
    for (const { draft, sources } of this.#entries.values()) {
      const { lat, lon, state } = draft.place
      if (lat === null || lon === null || state === 'retired' || lat < box.south || lat > box.north || lon < box.west || lon > box.east) continue
      const own = sources.filter((row) => row.source === source && row.name !== null)
      if (own.length > 0 && own.every((row) => row.last_seen_at < since)) count++
    }
    return count
  }
}
