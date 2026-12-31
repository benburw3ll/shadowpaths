// The dig: the API for the AI research run the owner starts with a button, and what it cost.
// Mounted at /api/v1/digs by ../index.ts. The press is the only thing that starts a dig, and no
// route here changes a setting (docs/adr/0006, decision 5).
import { Hono } from 'hono'
import type { DigFindOutcome, LatLon } from '../../../shared/contracts/core.ts'
import { type Dig, type DigAnswer, type DigBudget, DigDrop, DigFailure, type DigPlace, DigRefusal, type DigStarted, NewDig } from '../../../shared/contracts/digs.ts'
import { newId } from '../../../shared/ids.ts'
import { isUsableSpot } from '../../core/pickable.ts'
import { lacksOf } from '../../core/places.ts'
import type { RowOf } from '../../core/writes.ts'
import type { AppEnv, Env } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { badRequest, notFound, unavailable } from '../../lib/errors.ts'
import { logLine } from '../../lib/log.ts'
import { loadSettings } from '../../lib/settings.ts'
import { endLateDigs, fail } from './job.ts'
import { budget, canStartDig, costOfDig } from './model/index.ts'
import { regionFor } from './request.ts'

export const routes = new Hono<AppEnv>()

/** The press. It answers at once with the dig's id, and the job goes on by itself. */
routes.post('/', async (c) => {
  const { ask, ask_id } = await readBody(c, NewDig)
  const now = new Date()
  await endLateDigs(c.env, now)
  const settings = await loadSettings(c.env.DB)
  const start = await c.env.DB.prepare('SELECT lat, lon FROM start_points WHERE id = ? AND active = 1').bind(ask.start_point_id).first<LatLon>()
  if (start === null) throw badRequest('That start point is no longer there. Choose another one and ask again.')
  const region = regionFor(ask, start, settings)
  const may = await canStartDig(c.env, now)
  const refusal = !may.ok ? may.reason : region.states.length === 0 ? 'no-states' : null

  const id = newId()
  const add = (status: 'queued' | 'refused', reason: DigRefusal | null, only = '') =>
    c.env.DB.prepare(
      `INSERT INTO digs (id, ask_id, ask_json, region_json, status, fail_reason, mode, model, created_at)
       SELECT ?, (SELECT id FROM asks WHERE id = ?), ?, ?, ?, ?, ?, ?, ? ${only}`,
    )
      .bind(id, ask_id, JSON.stringify(ask), JSON.stringify(region), status, reason, settings['ai.dig_mode'], settings['ai.dig_model'], now.toISOString())
      .run()
  const refuse = async (reason: DigRefusal) => {
    await add('refused', reason)
    logLine('dig_refused', { dig: id, reason })
    return c.json({ id, refusal: reason } satisfies DigStarted)
  }
  if (refusal !== null) return refuse(refusal)

  // One statement looks and writes, so two presses at once start one dig (rule 7).
  const { meta } = await add('queued', null, "WHERE NOT EXISTS (SELECT 1 FROM digs WHERE status IN ('queued', 'running', 'checking'))")
  if (meta.changes === 0) return refuse('busy')
  try {
    await c.env.DIG_WORKFLOW.create({ id, params: { digId: id } })
  } catch {
    await fail(c.env, id, 'interrupted')
    throw unavailable('The dig did not start, and nothing was spent. Try again in a minute.')
  }
  logLine('dig_started', { dig: id })
  return c.json({ id, refusal: null } satisfies DigStarted, 201)
})

/** What is left this month, and whether a dig would start. Read only. */
routes.get('/budget', async (c) => {
  await endLateDigs(c.env)
  const [money, running, last] = await Promise.all([
    budget(c.env),
    c.env.DB.prepare("SELECT id FROM digs WHERE status IN ('queued', 'running', 'checking') LIMIT 1").first<{ id: string }>(),
    c.env.DB.prepare("SELECT id FROM digs WHERE status IN ('done', 'failed') ORDER BY created_at DESC, id DESC LIMIT 1").first<{ id: string }>(),
  ])
  const refusal = money.refusal ?? ((await loadSettings(c.env.DB))['sources.states'].length === 0 ? 'no-states' : null)
  return c.json({ ...money, refusal, running_id: running?.id ?? null, last_id: last?.id ?? null } satisfies DigBudget)
})

/** The last dig that started, or null. A press that was refused is not a dig. */
routes.get('/latest', async (c) => {
  await endLateDigs(c.env)
  const row = await c.env.DB.prepare("SELECT * FROM digs WHERE status <> 'refused' ORDER BY created_at DESC, id DESC LIMIT 1").first<RowOf<'digs'>>()
  return c.json({ dig: row === null ? null : await view(c.env, row) } satisfies DigAnswer)
})

routes.get('/:id', async (c) => {
  await endLateDigs(c.env)
  const row = await c.env.DB.prepare('SELECT * FROM digs WHERE id = ?').bind(c.req.param('id')).first<RowOf<'digs'>>()
  if (row === null) throw notFound('There is no such dig.')
  return c.json({ dig: await view(c.env, row) } satisfies DigAnswer)
})

/**
 * What the owner sees of a dig. A find that became a place is shown as the place stands now, so one
 * that has since been found private or gone is not shown. Nothing of a dropped find is here but its
 * reason, counted.
 */
async function view(env: Env, row: RowOf<'digs'>): Promise<Dig> {
  const { results } = await env.DB.prepare('SELECT outcome, reason FROM dig_finds WHERE dig_id = ?').bind(row.id).all<{ outcome: DigFindOutcome; reason: string | null }>()
  const places = await placesOf(env, row.id)
  const reasons = DigDrop.options.map((reason) => ({ reason, count: results.filter((find) => find.outcome === 'dropped' && find.reason === reason).length }))
  const failure = DigFailure.or(DigRefusal).safeParse(row.fail_reason)
  const checked = places.filter((place) => place.lacks.length === 0)
  return {
    id: row.id,
    ask_id: row.ask_id,
    status: row.status,
    failure: failure.success ? failure.data : null,
    created_at: row.created_at,
    finished_at: row.finished_at,
    cost_micro_usd: await costOfDig(env, row.id),
    checked,
    candidates: places.filter((place) => place.lacks.length > 0),
    known: results.filter((find) => find.outcome === 'known').length,
    dropped: reasons.filter(({ count }) => count > 0),
    fits: checked.length > 0 && results.some((find) => find.outcome === 'checked' && find.reason === 'fits'),
  }
}

/** The places a dig made, in a few queries however many there are: the screen asks every 5 seconds. */
async function placesOf(env: Env, digId: string): Promise<DigPlace[]> {
  const MADE = "(SELECT place_id FROM dig_finds WHERE dig_id = ? AND outcome IN ('checked', 'candidate'))"
  const read = <T>(sql: string) => env.DB.prepare(sql).bind(digId).all<T>()
  const [places, spots, facts, tags] = await Promise.all([
    read<RowOf<'places'>>(`SELECT * FROM places WHERE id IN ${MADE} AND state <> 'retired' ORDER BY id`),
    // The spot that shows comes first, as a pick would show it.
    read<RowOf<'parking_spots'>>(`SELECT * FROM parking_spots WHERE place_id IN ${MADE} ORDER BY preferred DESC, walk_to_place_m IS NULL, walk_to_place_m, id`),
    read<Pick<RowOf<'checks'>, 'place_id' | 'fact'>>(`SELECT DISTINCT place_id, fact FROM checks WHERE place_id IN ${MADE}`),
    read<RowOf<'place_tags'>>(`SELECT * FROM place_tags WHERE place_id IN ${MADE} ORDER BY created_at, tag_slug`),
  ])
  return places.results.map((place) => {
    const own = <T extends { place_id: string }>({ results }: { results: T[] }) => results.filter((row) => row.place_id === place.id)
    const known = new Map(own(facts).map((row) => [row.fact, { by_owner: false }]))
    return {
      place_id: place.id,
      name: place.name,
      what_is_there: place.summary,
      tag: own(tags)[0]?.tag_slug ?? null,
      parking: own(spots).find(isUsableSpot)?.kind ?? null,
      access: place.access,
      dogs: place.dogs,
      lacks: lacksOf({ stored: null, place, spots: own(spots), facts: known, people: [], checks: [], also: [] }),
    }
  })
}
