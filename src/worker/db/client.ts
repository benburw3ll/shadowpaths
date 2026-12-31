// The database through Drizzle, for queries where its types help. Plain SQL through `env.DB` is as
// good, and is what the pick rule needs (src/worker/core/pickable.ts). FROZEN after wave 1.
import { type DrizzleD1Database, drizzle } from 'drizzle-orm/d1'
import type { Env } from '../env.ts'
import * as schema from './schema/index.ts'

export type Orm = DrizzleD1Database<typeof schema>

export function orm(env: Pick<Env, 'DB'>): Orm {
  return drizzle(env.DB, { schema })
}
