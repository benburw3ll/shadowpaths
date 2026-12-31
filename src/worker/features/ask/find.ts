// The one query behind an ask: every place that fits it (docs/adr/0007, decision 3).
//
// What may be picked, what is an extra, what is walked and which spot is shown come from the texts
// in src/worker/core/pickable.ts and from nowhere else (hard rules 5 and 6).
import { driveBand } from '../../../shared/contracts/ask.ts'
import type { Ask, DriveMethod, IsolatedGuess, LandKind, ParkingKind } from '../../../shared/contracts/core.ts'
import type { Settings } from '../../../shared/settings/index.ts'
import { EXTRA_SQL, PICKABLE_SQL, SHOWN_SPOT_ID_SQL, WALKED_SQL } from '../../core/pickable.ts'
import type { Db } from '../../core/writes.ts'

/** A place that fits, with only what the order needs. */
export interface Fit {
  place_id: string
  spot_id: string
  drive_min: number
  drive_method: DriveMethod
  walk_m: number | null
  isolated: IsolatedGuess
  land_kind: LandKind | null
  parking_kind: ParkingKind
  tags: string[]
  walked: boolean
  /** To look at from the road. False: `pickable` holds for it. */
  extra: boolean
}

type FitRow = Omit<Fit, 'tags' | 'walked' | 'extra'> & { tags: string; walked: 0 | 1; extra: 0 | 1 }

const ISOLATED_SQL = `COALESCE(p.isolated_cards, p.isolated_guess)`

/** The most places one ask is worked out from: the free plan gives a request little time. */
export const FITS_MAX = 2000

// It starts from the drives inside the band, which have an index, and keeps a drive only when it
// goes to the spot its place shows. What is over the limit is what `choose()` would want least. The
// few places that are walked or only to look at are all in. Then come the ones with a tag that was
// asked for, since only those may be picks, the ones known to be quiet, and the nearest drives.
const FITS_SQL = `
  SELECT p.id AS place_id, spot.id AS spot_id, d.drive_min, d.method AS drive_method, p.walk_m,
    ${ISOLATED_SQL} AS isolated, p.land_kind, spot.kind AS parking_kind,
    (SELECT json_group_array(t.tag_slug) FROM place_tags t WHERE t.place_id = p.id) AS tags,
    ${WALKED_SQL} AS walked, ${EXTRA_SQL} AS extra
  FROM drive_times d
  JOIN parking_spots spot ON spot.id = d.parking_spot_id
  JOIN places p ON p.id = spot.place_id
  WHERE d.start_point_id = ?1 AND d.drive_min BETWEEN ?2 AND ?3
    AND spot.id = ${SHOWN_SPOT_ID_SQL}
    AND (
      (${PICKABLE_SQL} AND p.walk_m >= ?4 AND (?5 = 0 OR ${ISOLATED_SQL} <> 'no'))
      OR ${EXTRA_SQL}
    )
  ORDER BY walked DESC, extra DESC,
    EXISTS (SELECT 1 FROM place_tags t WHERE t.place_id = p.id AND t.tag_slug IN (SELECT value FROM json_each(?6))) DESC,
    ?5 = 1 AND ${ISOLATED_SQL} = 'unknown', ABS(d.drive_min - ?7), p.id
  LIMIT ${FITS_MAX}`

/** Every test but the tags, which the wildcard may fail: `choose()` applies them. */
export async function findFits(db: Db, ask: Ask, settings: Settings): Promise<Fit[]> {
  const band = driveBand(ask.drive_min, settings['ask.flex_accept_min'])
  const least = wantMetres(ask, settings) * settings['ask.walk_fit_ratio']
  const { results } = await db.prepare(FITS_SQL).bind(ask.start_point_id, band.from, band.to, least, ask.isolated ? 1 : 0, JSON.stringify(ask.tags), ask.drive_min).all<FitRow>()
  return results.map((row) => ({ ...row, tags: JSON.parse(row.tags) as string[], walked: row.walked === 1, extra: row.extra === 1 }))
}

/** The walk asked for, in metres (docs/adr/0003, decision 11). */
export const wantMetres = (ask: Ask, settings: Settings) => ask.walk_min * settings['ask.walk_pace_m_per_min']

/** How many walks the owner has had at places of each tag. */
export async function walksByTag(db: Db): Promise<Map<string, number>> {
  const { results } = await db.prepare('SELECT t.tag_slug AS tag, COUNT(*) AS walks FROM walks w JOIN place_tags t ON t.place_id = w.place_id GROUP BY t.tag_slug').bind().all<{ tag: string; walks: number }>()
  return new Map(results.map((row) => [row.tag, row.walks]))
}
