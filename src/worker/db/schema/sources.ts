// What a pull reads and leaves behind. `docs/adr/0004-sources.md`, decisions 3 and 7. FROZEN after wave 1.
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { SOURCE_PULL_STATUSES } from '../../../shared/contracts/core.ts'
import { oneOf } from './helpers.ts'
import { tags } from './places.ts'

/**
 * The kinds of place a source's loader brings in, and the tag each maps to. `kind` is the source's
 * own word, such as `historic=ruins`. A fresh database holds no rows: a pull brings them.
 */
export const sourceKinds = sqliteTable(
  'source_kinds',
  {
    source: text('source').notNull(),
    kind: text('kind').notNull(),
    tag_slug: text('tag_slug')
      .notNull()
      .references(() => tags.slug),
  },
  (t) => [primaryKey({ columns: [t.source, t.kind] })],
)

/** One run of a pull, for one source and one state. Nothing schedules a pull. */
export const sourcePulls = sqliteTable(
  'source_pulls',
  {
    id: text('id').primaryKey(),
    source: text('source').notNull(),
    state_key: text('state_key').notNull(),
    status: text('status', { enum: SOURCE_PULL_STATUSES }).notNull(),
    resume_at: text('resume_at'),
    rows_written: integer('rows_written').notNull(),
    started_at: text('started_at').notNull(),
    finished_at: text('finished_at'),
  },
  (t) => [check('source_pulls_status_check', oneOf(t.status, SOURCE_PULL_STATUSES)), index('source_pulls_source_idx').on(t.source, t.state_key, t.started_at)],
)
