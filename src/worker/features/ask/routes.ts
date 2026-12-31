// The ask: the API for an ask, its picks, and the saved presets.
// Mounted at /api/v1/ask by ../index.ts. An ask is numbers and tags: nothing here calls a model.
import { Hono } from 'hono'
import { AskPreset, AskRequest, ChoosePlace, type AskFormAnswer, type PresetsAnswer, type StoredAsk } from '../../../shared/contracts/ask.ts'
import { Ask, Id, type Tag } from '../../../shared/contracts/core.ts'
import { EXTRA_SQL, PICKABLE_SQL, USABLE_SPOT_SQL, WALKED_SQL } from '../../core/pickable.ts'
import { type Db, type RowOf, applyWrites, deleteRows, insertRow, updateRow } from '../../core/writes.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { notFound } from '../../lib/errors.ts'
import { logLine } from '../../lib/log.ts'
import { loadSettings } from '../../lib/settings.ts'
import { choosePlace, runAsk } from './run.ts'

export const routes = new Hono<AppEnv>()

/** An ask as it was stored, or null when it no longer reads as one. */
function readAsk(json: string): Ask | null {
  const parsed = Ask.safeParse(JSON.parse(json))
  return parsed.success ? parsed.data : null
}

function idIn(text: string): string {
  const id = Id.safeParse(text)
  if (!id.success) throw notFound()
  return id.data
}

async function presetsOf(db: Db): Promise<AskPreset[]> {
  const { results } = await db.prepare('SELECT * FROM ask_presets ORDER BY sort, created_at, id').bind().all<RowOf<'ask_presets'>>()
  return results.flatMap(({ id, name, ask_json, sort }) => {
    const ask = readAsk(ask_json)
    return ask ? [{ id, name, ask, sort }] : []
  })
}

/** Answers an ask: picks, a wildcard, what has been walked, and what to say about them. */
routes.post('/', async (c) => {
  const request = await readBody(c, AskRequest)
  const began = Date.now()
  const answer = await runAsk(c.env, request)
  logLine('ask', {
    ask_id: answer.id,
    picks: answer.picks.length,
    wildcards: answer.wildcards.length,
    already_been: answer.already_been.length,
    extras: answer.extras.length,
    drives_todo: answer.notes.drives_todo,
    ms: Date.now() - began,
  })
  return c.json(answer)
})

/** What the form is made of: the tags in use, the limits, the last ask and the presets. */
routes.get('/form', async (c) => {
  const db = c.env.DB
  const [settings, tags, last, presets] = await Promise.all([
    loadSettings(db),
    db.prepare('SELECT * FROM tags WHERE active = 1 ORDER BY sort, slug').all<RowOf<'tags'>>(),
    db.prepare('SELECT ask_json FROM asks ORDER BY created_at DESC, id DESC LIMIT 1').first<{ ask_json: string }>(),
    presetsOf(db),
  ])
  return c.json({
    tags: tags.results.map(({ slug, label, sort, added_by }): Tag => ({ slug, label, sort, active: true, added_by })),
    limits: { max_drive_min: settings['ask.max_drive_min'], flex_accept_min: settings['ask.flex_accept_min'], walk_pace_m_per_min: settings['ask.walk_pace_m_per_min'] },
    last: last && readAsk(last.ask_json),
    presets,
  } satisfies AskFormAnswer)
})

routes.get('/presets', async (c) => c.json({ presets: await presetsOf(c.env.DB) } satisfies PresetsAnswer))

/** Saves a preset, or changes the one with this id. */
routes.put('/presets', async (c) => {
  const { id, name, ask, sort } = await readBody(c, AskPreset)
  const now = new Date().toISOString()
  const row = { name, ask_json: JSON.stringify(ask), sort, updated_at: now }
  await applyWrites(c.env.DB, [insertRow('ask_presets', { id, ...row, created_at: now }, 'ignore'), updateRow('ask_presets', { id }, row)])
  return c.json({ presets: await presetsOf(c.env.DB) } satisfies PresetsAnswer)
})

routes.delete('/presets/:id', async (c) => {
  await applyWrites(c.env.DB, [deleteRows('ask_presets', { id: idIn(c.req.param('id')) })])
  return c.json({ presets: await presetsOf(c.env.DB) } satisfies PresetsAnswer)
})

/** What a place shown for an ask may be shown as now, by the one predicate. Null: not at all. */
const ROLE_NOW_SQL = `CASE WHEN ${USABLE_SPOT_SQL} THEN
  CASE WHEN ${EXTRA_SQL} THEN 'extra' WHEN ${PICKABLE_SQL} AND ${WALKED_SQL} THEN 'already-been' WHEN ${PICKABLE_SQL} THEN k.role END
END`

/** A stored ask and what it showed, by id: what a place is like now is the place's own to say. */
routes.get('/:id', async (c) => {
  const id = idIn(c.req.param('id'))
  const row = await c.env.DB.prepare('SELECT * FROM asks WHERE id = ?').bind(id).first<RowOf<'asks'>>()
  const ask = row && readAsk(row.ask_json)
  if (!row || !ask) throw notFound('There is no such ask.')
  const { results: shown } = await c.env.DB.prepare(
    `SELECT k.place_id, k.parking_spot_id, k.role, ${ROLE_NOW_SQL} AS role_now, k.rank, k.drive_min, k.chosen_at
     FROM ask_picks k JOIN places p ON p.id = k.place_id LEFT JOIN parking_spots s ON s.id = k.parking_spot_id
     WHERE k.ask_id = ?
     ORDER BY CASE k.role WHEN 'pick' THEN 0 WHEN 'wildcard' THEN 1 WHEN 'already-been' THEN 2 ELSE 3 END, k.rank`,
  )
    .bind(id)
    .all<StoredAsk['shown'][number]>()
  return c.json({ id, ask, created_at: row.created_at, shown } satisfies StoredAsk)
})

/** The place the owner is going to. Choosing another takes its place. */
routes.put('/:id/chosen', async (c) => {
  const id = idIn(c.req.param('id'))
  const { place_id } = await readBody(c, ChoosePlace)
  await choosePlace(c.env.DB, id, place_id)
  return c.json({ place_id })
})
