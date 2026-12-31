// The check: the API for what moves a place between candidate and checked.
// Mounted at /api/v1/check by ../index.ts.
import { Hono } from 'hono'
import { type CheckResult, Id } from '../../../shared/contracts/core.ts'
import type { AppEnv } from '../../env.ts'
import { notFound } from '../../lib/errors.ts'
import { checkOnePlace } from './index.ts'

export const routes = new Hono<AppEnv>()

/** "Check it now", for one place. It answers with a `CheckResult`. */
routes.post('/places/:id', async (c) => {
  const id = Id.safeParse(c.req.param('id'))
  const result = id.success ? await checkOnePlace(c.env, id.data) : null
  if (result === null) throw notFound('There is no such place.')
  return c.json(result satisfies CheckResult)
})
