// One place with all that is known of it: each fact with whose word it is, when it was checked and
// what stands behind it (hard rule 7), and what the check still lacks.
import { type CheckFact, isolatedAnswer } from '../../../shared/contracts/core.ts'
import type { PlaceCounts, PlaceEvidence, PlaceView } from '../../../shared/contracts/places.ts'
import { PICKABLE_SQL, SHOWN_SPOT_ID_SQL, WALKED_SQL, isUsableSpot } from '../../core/pickable.ts'
import { lacksOf, loadPlace } from '../../core/places.ts'
import type { Db, RowOf } from '../../core/writes.ts'
import { doublesOf, maybeDoubles } from './near.ts'

/** The rows behind a place's facts, newest first. A place that is checked for years has more. */
const CHECKS_READ = 300

type Check = Pick<RowOf<'checks'>, 'parking_spot_id' | 'fact' | 'value' | 'source' | 'evidence_url' | 'evidence_note' | 'checked_at'>

/** Only a web address is ever a link. */
const webAddress = (url: string | null) => (url !== null && /^https?:\/\//i.test(url) ? url : null)

/** The note of a card's row is the walk's id, which says nothing to a reader. */
const evidenceOf = (check: Check | undefined) => ({ evidence_url: webAddress(check?.evidence_url ?? null), evidence_note: check === undefined || check.source === 'card' ? null : check.evidence_note })

export async function placeView(db: Db, id: string): Promise<PlaceView | null> {
  const all = <T>(sql: string) => db.prepare(sql).bind(id).all<T>()
  const [draft, checks, tags, sources, walks, rule] = await Promise.all([
    loadPlace(db, id),
    // A match the owner refused is kept as a location row that is no location.
    all<Check>(`SELECT parking_spot_id, fact, value, source, evidence_url, evidence_note, checked_at FROM checks WHERE place_id = ? AND value NOT LIKE 'not:%' ORDER BY checked_at DESC, id DESC LIMIT ${CHECKS_READ}`),
    all<PlaceView['tags'][number]>('SELECT g.slug, g.label FROM place_tags pt JOIN tags g ON g.slug = pt.tag_slug WHERE pt.place_id = ? ORDER BY g.sort, g.slug'),
    all<PlaceView['sources'][number]>('SELECT source, name, url, last_seen_at FROM place_sources WHERE place_id = ? ORDER BY first_seen_at, source, source_ref'),
    all<PlaceView['walks'][number]>('SELECT w.id, w.walked_on, w.origin, w.memo, c.rating FROM walks w LEFT JOIN cards c ON c.walk_id = w.id WHERE w.place_id = ? ORDER BY w.walked_on IS NULL, w.walked_on DESC, w.id DESC'),
    db.prepare(`SELECT ${PICKABLE_SQL} AS pickable, ${SHOWN_SPOT_ID_SQL} AS shown, (SELECT m.name FROM places m WHERE m.id = p.merged_into_id) AS into_name FROM places p WHERE p.id = ?`).bind(id).first<{ pickable: number; shown: string | null; into_name: string | null }>(),
  ])
  if (draft === null || rule === null) return null
  const { place, spots } = draft
  const near = place.state === 'retired' ? [] : await doublesOf(db, place)

  /** The newest row of a fact that says what is in force, from whoever's word is in force. */
  const find = (fact: CheckFact, wanted: { value?: string; source?: string | null; not?: string; spot?: string }): Check | undefined => {
    const rows = checks.results.filter((row) => row.fact === fact && row.parking_spot_id === (wanted.spot ?? null) && row.source !== wanted.not && (!wanted.source || row.source === wanted.source))
    return rows.find((row) => row.value === wanted.value) ?? rows[0]
  }
  /** A fact whose source and day are columns of the place. */
  const held = (fact: 'access' | 'dogs', source: string | null, at: string | null): PlaceEvidence | null => (source === null || at === null ? null : { source, checked_at: at, ...evidenceOf(find(fact, { value: place[fact], source })) })
  /** Behind a spot's reach: the owner's or a card's word once it is confirmed, else its own source's. */
  const reachOf = (spot: (typeof spots)[number]) => find('reach', { value: spot.reach, spot: spot.id, source: spot.reach === 'confirmed' ? null : spot.source })
  const fromRow = (row: Check | undefined): PlaceEvidence | null => (row === undefined ? null : { source: row.source, checked_at: row.checked_at, ...evidenceOf(row) })

  return {
    id: place.id,
    name: place.name,
    summary: place.summary,
    lat: place.lat,
    lon: place.lon,
    state: place.state,
    retired_reason: place.retired_reason,
    merged_into: place.merged_into_id === null ? null : { id: place.merged_into_id, name: rule.into_name ?? place.name },
    access: place.access,
    dogs: place.dogs,
    dogs_note: place.dogs_note,
    land_kind: place.land_kind,
    walk_m: place.walk_m,
    isolated: isolatedAnswer(place),
    standout: place.standout === 1,
    source: place.source,
    tags: tags.results,
    spots: spots.map((spot) => ({
      id: spot.id,
      place_id: spot.place_id,
      lat: spot.lat,
      lon: spot.lon,
      kind: spot.kind,
      state: spot.state,
      reach: spot.reach,
      walk_to_place_m: spot.walk_to_place_m,
      entrance_lat: spot.entrance_lat,
      entrance_lon: spot.entrance_lon,
      entrance_note: spot.entrance_note,
      preferred: spot.preferred === 1,
      note: spot.note,
      source: spot.source,
      checked_at: spot.checked_at,
      counts: isUsableSpot(spot),
      shown: spot.id === rule.shown,
      said_by: reachOf(spot)?.source ?? spot.source,
      ...evidenceOf(reachOf(spot)),
    })),
    evidence: {
      location: place.lat === null || place.lon === null ? null : fromRow(find('location', { value: `${place.lat.toFixed(5)},${place.lon.toFixed(5)}` })),
      access: held('access', place.access_source, place.access_checked_at),
      dogs: held('dogs', place.dogs_source, place.dogs_checked_at),
      'walk-m': place.walk_m === null ? null : fromRow(find('walk-m', { value: String(place.walk_m), source: place.walk_m_source })),
      isolated: fromRow(place.isolated_cards === null ? find('isolated', { value: place.isolated_guess, not: 'card' }) : find('isolated', { value: place.isolated_cards, source: 'card' })),
    },
    sources: sources.results.map((source) => ({ ...source, url: webAddress(source.url) })),
    walks: walks.results,
    near,
    lacks: lacksOf(draft),
    pickable: rule.pickable === 1,
  }
}

/** How many places there are, by state, tag and source. What is retired is only counted as that. */
export async function placeCounts(db: Db): Promise<PlaceCounts> {
  const [doubles, states, tags, sources] = await Promise.all([
    maybeDoubles(db),
    db.prepare(`SELECT p.state, count(*) AS n, sum(${WALKED_SQL}) AS walked FROM places p GROUP BY p.state`).bind().all<{ state: keyof PlaceCounts['states']; n: number; walked: number }>(),
    db
      .prepare(
        `SELECT g.slug, g.label, coalesce(t.n, 0) AS count FROM tags g
           LEFT JOIN (SELECT pt.tag_slug, count(*) AS n FROM place_tags pt JOIN places p ON p.id = pt.place_id WHERE p.state <> 'retired' GROUP BY pt.tag_slug) t ON t.tag_slug = g.slug
          WHERE g.active = 1 ORDER BY g.sort, g.slug`,
      )
      .bind()
      .all<PlaceCounts['tags'][number]>(),
    db
      .prepare(
        `SELECT source, count(*) AS count FROM (
           SELECT p.id, p.source FROM places p WHERE p.state <> 'retired'
           UNION SELECT p.id, ps.source FROM place_sources ps JOIN places p ON p.id = ps.place_id WHERE p.state <> 'retired'
         ) GROUP BY source ORDER BY count DESC, source`,
      )
      .bind()
      .all<PlaceCounts['sources'][number]>(),
  ])
  const counts: PlaceCounts = { states: { unlocated: 0, candidate: 0, checked: 0, retired: 0 }, walked: 0, doubles: doubles.length, tags: tags.results, sources: sources.results }
  for (const { state, n, walked } of states.results) {
    counts.states[state] = n
    if (state !== 'retired') counts.walked += walked
  }
  return counts
}
