// One thing a source brings, in one shape whatever the source is: what it is called, where it is,
// and every id it goes by. ./pull.ts makes a place of it, or finds the place it already is.
import type { LatLon } from '../../src/shared/contracts/core.ts'
import type { SourceRef } from '../../src/worker/core/duplicates.ts'

export interface SourceRecord {
  source: 'osm' | 'padus' | 'wikidata' | 'nrhp'
  source_ref: string
  name: string
  url: string | null
  at: LatLon
  /** A line on what is there, in words we may keep. Null: one is built from the kind. */
  summary: string | null
  tags: readonly string[]
  /** What other sources call this very thing. Each is kept, so their own pull finds the place. */
  also: readonly (SourceRef & { url: string | null })[]
  /** Other ids of the same line in the same source, where it may have been brought in before. */
  was: readonly SourceRef[]
  /** The unit of public land it is, for a park. */
  unit: string | null
  /** Other points the pin may be at instead, when only the map around them can tell. */
  or_at: readonly LatLon[]
}

/** What was left out, by why. Counts only: a name is never printed. */
export interface Skipped {
  nameless: number
  private: number
}
