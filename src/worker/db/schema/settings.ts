// Settings live in one table (`docs/adr/0001-stack-and-hosting.md`, decision 11). `value` holds
// JSON. A setting with no row takes the default written beside its name in `src/shared/settings/`.
// The one exception is `ai.monthly_cap_usd`, which has no default in code. FROZEN after wave 1.
import { sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updated_at: text('updated_at').notNull(),
})
