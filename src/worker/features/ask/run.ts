// Answering an ask: find what fits, choose what is shown, keep a record of it, and answer with all
// a screen needs (docs/adr/0007). It calls no outside service and no model.
import { type AskAnswer, type AskRequest, type ShownPlace, driveBand } from '../../../shared/contracts/ask.ts'
import type { AskPickRole } from '../../../shared/contracts/core.ts'
import { type Db, applyWrites, deleteRows, insertRow } from '../../core/writes.ts'
import type { Env } from '../../env.ts'
import { badRequest, conflict, notFound } from '../../lib/errors.ts'
import { loadSettings } from '../../lib/settings.ts'
import { driveStatus } from '../drive/index.ts'
import { loadTaste } from '../taste/index.ts'
import { type Chosen, choose } from './choose.ts'
import { findFits, walksByTag } from './find.ts'

type DetailRow = Omit<ShownPlace, 'role' | 'tags' | 'spot' | 'drive_min' | 'drive_method' | 'reasons' | 'unusual'> & { tags: string; spot: string }

const DETAILS_SQL = `
  SELECT p.id AS place_id, p.name, p.summary, p.access, p.access_source, p.access_checked_at, p.dogs, p.dogs_note, p.dogs_source, p.dogs_checked_at,
    COALESCE(p.isolated_cards, p.isolated_guess) AS isolated, p.walk_m,
    (SELECT json_group_array(json_object('slug', slug, 'label', label)) FROM (
      SELECT g.slug, g.label FROM place_tags t JOIN tags g ON g.slug = t.tag_slug WHERE t.place_id = p.id AND g.active = 1 ORDER BY g.sort)) AS tags,
    (SELECT MAX(w.walked_on) FROM walks w WHERE w.place_id = p.id) AS last_walked_on,
    json_object('id', s.id, 'place_id', s.place_id, 'lat', s.lat, 'lon', s.lon, 'kind', s.kind, 'state', s.state, 'reach', s.reach, 'walk_to_place_m', s.walk_to_place_m,
      'entrance_lat', s.entrance_lat, 'entrance_lon', s.entrance_lon, 'entrance_note', s.entrance_note, 'preferred', json(iif(s.preferred, 'true', 'false')),
      'note', s.note, 'source', s.source, 'checked_at', s.checked_at) AS spot
  FROM parking_spots s JOIN places p ON p.id = s.place_id
  WHERE s.id IN (SELECT value FROM json_each(?))`

/** The places as a screen shows them, in the order they were chosen. */
async function describe(db: Db, chosen: readonly Chosen[]): Promise<ShownPlace[]> {
  const { results } = await db.prepare(DETAILS_SQL).bind(JSON.stringify(chosen.map((one) => one.fit.spot_id))).all<DetailRow>()
  const rows = new Map(results.map((row) => [row.place_id, row]))
  return chosen.map(({ fit, role, reasons, unusual }) => {
    const { tags, spot, ...row } = rows.get(fit.place_id)!
    const labels = JSON.parse(tags) as ShownPlace['tags']
    return {
      ...row,
      role,
      tags: labels,
      spot: JSON.parse(spot) as ShownPlace['spot'],
      drive_min: fit.drive_min,
      drive_method: fit.drive_method,
      reasons,
      unusual: unusual && { ...unusual, label: labels.find((tag) => tag.slug === unusual.tag)?.label ?? unusual.tag },
    }
  })
}

/** Refuses an id that already stands for another ask. The same ask again is one ask. */
async function refuseReuse(db: Db, { id, ask }: AskRequest): Promise<void> {
  const stored = await db.prepare('SELECT ask_json FROM asks WHERE id = ?').bind(id).first<{ ask_json: string }>()
  if (stored && stored.ask_json !== JSON.stringify(ask)) throw conflict('That ask was already made with other choices. Try again.')
}

export async function runAsk(env: Env, request: AskRequest): Promise<AskAnswer> {
  const { id, ask } = request
  const settings = await loadSettings(env.DB)
  if (ask.drive_min > settings['ask.max_drive_min']) throw badRequest(`The longest drive is ${settings['ask.max_drive_min']} minutes.`)
  await refuseReuse(env.DB, request)
  // It also refuses a start point that is no longer in use.
  const drives = await driveStatus(env.DB, ask.start_point_id, settings)

  const [fits, taste, walks] = await Promise.all([findFits(env.DB, ask, settings), loadTaste(env), walksByTag(env.DB)])
  const chosen = choose(fits, ask, settings, taste, walks)
  const places = await describe(env.DB, chosen)

  const created_at = new Date().toISOString()
  await applyWrites(env.DB, [
    insertRow('asks', { id, start_point_id: ask.start_point_id, ask_json: JSON.stringify(ask), created_at }, 'ignore'),
    // Sent twice, it may find more the second time: the record is what was shown last.
    deleteRows('ask_picks', { ask_id: id }),
    ...chosen.map(({ fit, role, rank, reasons, unusual }) =>
      insertRow('ask_picks', { ask_id: id, place_id: fit.place_id, parking_spot_id: fit.spot_id, role, rank, drive_min: fit.drive_min, reason_json: JSON.stringify({ reasons, unusual }) }),
    ),
  ])

  const as = (role: AskPickRole) => places.filter((place) => place.role === role)
  const picks = as('pick')
  return {
    id,
    ask,
    created_at,
    band: driveBand(ask.drive_min, settings['ask.flex_accept_min']),
    picks,
    wildcards: as('wildcard'),
    already_been: as('already-been'),
    extras: as('extra'),
    notes: { too_few: picks.length < settings['ask.picks'], estimates: places.some((place) => place.drive_method === 'estimate'), drives_todo: drives.todo },
  }
}

/** Marks the one place of an ask the owner is going to. */
export async function choosePlace(db: Db, askId: string, placeId: string): Promise<void> {
  const shown = await db.prepare('SELECT 1 FROM ask_picks WHERE ask_id = ? AND place_id = ?').bind(askId, placeId).first()
  if (shown === null) throw notFound('That place was not shown for this ask.')
  await applyWrites(db, [{ sql: 'UPDATE ask_picks SET chosen_at = CASE place_id WHEN ? THEN ? END WHERE ask_id = ?', params: [placeId, new Date().toISOString(), askId] }])
}
