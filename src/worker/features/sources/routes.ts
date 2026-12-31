// Sources: the API for the credits the app shows and the last pull of each source and state.
// Mounted at /api/v1/sources by ../index.ts. Which states are on is the setting `sources.states`.
import { Hono } from 'hono'
import type { SourcePullView, SourcesAnswer } from '../../../shared/contracts/sources.ts'
import type { AppEnv } from '../../env.ts'
import { creditsFor } from './credits.ts'

export const routes = new Hono<AppEnv>()

routes.get('/', async (c) => {
  const { results: pulls } = await c.env.DB.prepare(
    `SELECT source, state_key, status, rows_written, started_at, finished_at
       FROM (SELECT *, row_number() OVER (PARTITION BY source, state_key ORDER BY started_at DESC, id DESC) AS nth FROM source_pulls)
      WHERE nth = 1
      ORDER BY state_key, source`,
  ).all<SourcePullView>()
  return c.json({ credits: creditsFor(pulls.map((pull) => pull.source)), pulls } satisfies SourcesAnswer)
})
