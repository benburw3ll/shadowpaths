// Sample County: the one invented region that tests, screenshots and local development use
// (docs/adr/0002, decision 4). FROZEN after wave 1: more rows go in fixtures/<feature>/.
//
//   const { rows, id } = sampleCounty()
//   await applyWrites(env.DB, sampleWrites({ home: true }))
import { TABLE_NAMES, type TableName } from '../../src/worker/db/schema/index.ts'
import { type NewRowOf, type Write, insertRow } from '../../src/worker/core/writes.ts'
import { LOADED_AT, buildPlaces, fixtureId } from './build.ts'
import { PICKABLE_NUMBERS, PLACE_SPECS } from './places.ts'

export { LOADED_AT, fixtureId } from './build.ts'
export { PICKABLE_NUMBERS } from './places.ts'

export type SampleRows = { [T in TableName]?: NewRowOf<T>[] }

/** The four towns of the region. */
export const TOWNS = {
  sampletown: { name: 'Sampletown', lat: 30.5, lon: -39.5 },
  mockford: { name: 'Mockford', lat: 30.62, lon: -39.31 },
  testbury: { name: 'Testbury', lat: 30.34, lon: -39.72 },
  exampleton: { name: 'Exampleton', lat: 30.78, lon: -39.64 },
} as const

/** The fixture Home. A fresh database has none, so whoever wants it asks for it. */
export const SAMPLE_HOME: NewRowOf<'start_points'> = {
  id: fixtureId('start', 1),
  kind: 'home',
  label: 'Home',
  address_text: '1 Example Street, Sampletown',
  lat: TOWNS.sampletown.lat,
  lon: TOWNS.sampletown.lon,
  active: 1,
  created_at: LOADED_AT,
}

/** The id of a place by its name, so a test reads as what it means. */
export function placeId(name: string): string {
  const spec = PLACE_SPECS.find((place) => place.name === name)
  if (!spec) throw new Error(`Sample County has no place called "${name}"`)
  return fixtureId('place', spec.n)
}

export const PICKABLE_IDS: readonly string[] = PICKABLE_NUMBERS.map((n) => fixtureId('place', n))

/** Every row of the region, by table. */
export function sampleCounty(options: { home?: boolean } = {}): SampleRows {
  const places = buildPlaces(PLACE_SPECS)
  return {
    ...places,
    // A seed record that is only a note of what the walk was: a walk with no place.
    walks: [
      ...places.walks,
      { id: fixtureId('walk', 100), place_id: null, parking_spot_id: null, walked_on: null, origin: 'seed', memo: 'the walk along the old timber bridge', created_at: LOADED_AT },
    ],
    source_pulls: [
      { id: fixtureId('pull', 1), source: 'osm', state_key: 'zz', status: 'done', resume_at: null, rows_written: 412, started_at: '2026-12-01T10:00:00.000Z', finished_at: LOADED_AT },
      { id: fixtureId('pull', 2), source: 'padus', state_key: 'zz', status: 'paused', resume_at: 'unit-120', rows_written: 96, started_at: '2026-12-01T09:00:00.000Z', finished_at: null },
    ],
    start_points: options.home ? [SAMPLE_HOME] : [],
  }
}

/** The writes that load rows, parents before children. A row that is already there is left alone. */
export function writesFor(rows: SampleRows): Write[] {
  // A place that was merged into another points at it, so it goes after.
  const places = [...(rows.places ?? [])].sort((a, b) => Number(!!a.merged_into_id) - Number(!!b.merged_into_id))
  const ordered: SampleRows = { ...rows, places }
  return TABLE_NAMES.flatMap((table) => (ordered[table] ?? []).map((row) => insertRow(table, row as never, 'ignore')))
}

export function sampleWrites(options: { home?: boolean } = {}): Write[] {
  return writesFor(sampleCounty(options))
}
