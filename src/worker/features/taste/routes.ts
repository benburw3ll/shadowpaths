// Taste: the API for what was learned from the cards, and the owner's corrections of it.
// Mounted at /api/v1/taste by ../index.ts.
import { Hono } from 'hono'
import { TasteCorrection, type TastePage } from '../../../shared/contracts/taste.ts'
import type { AppEnv, Env } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { refused } from '../../lib/errors.ts'
import { isSignal, readTastePage } from './page.ts'

export const routes = new Hono<AppEnv>()

routes.get('/', async (c) => c.json((await readTastePage(c.env)) satisfies TastePage))

async function signalIn(env: Env, key: string): Promise<string> {
  if (!(await isSignal(env, key))) throw refused('That is not something a place can be.')
  return key
}

/** The owner's word over what was learned. */
routes.put('/corrections/:key', async (c) => {
  const key = await signalIn(c.env, c.req.param('key'))
  const { verdict } = await readBody(c, TasteCorrection)
  await c.env.DB.prepare('INSERT INTO taste_corrections (key, verdict, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET verdict = excluded.verdict, updated_at = excluded.updated_at')
    .bind(key, verdict, new Date().toISOString())
    .run()
  return c.json((await readTastePage(c.env)) satisfies TastePage)
})

/** Back to what was learned. */
routes.delete('/corrections/:key', async (c) => {
  const key = await signalIn(c.env, c.req.param('key'))
  await c.env.DB.prepare('DELETE FROM taste_corrections WHERE key = ?').bind(key).run()
  return c.json((await readTastePage(c.env)) satisfies TastePage)
})
