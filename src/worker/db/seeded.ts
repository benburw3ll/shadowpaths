// The rows the first migration puts in a fresh database, and no others (docs/adr/0001, decision 10).
// The migration writes them as SQL; a test proves the two agree. FROZEN after wave 1.
import type { NewRowOf } from '../core/writes.ts'

const SEEDED_AT = '2026-12-31T00:00:00.000Z'

/** The kinds of place the owner filters on. They are rows, never code: no code branches on a slug. */
export const SEEDED_TAGS: readonly NewRowOf<'tags'>[] = (
  [
    ['abandoned', 'Abandoned'],
    ['ruins', 'Ruins'],
    ['quirky', 'Quirky'],
    ['industrial', 'Industrial'],
    ['urban', 'Urban'],
    ['nature', 'Nature'],
    ['state-park', 'State park'],
    ['other-park', 'Other park'],
    ['rail-bed', 'Rail bed'],
    ['ghost-town', 'Ghost town'],
    ['cemetery', 'Cemetery'],
    ['water', 'Water'],
  ] as const
).map(([slug, label], i) => ({ slug, label, sort: i + 1, active: 1, added_by: 'list', created_at: SEEDED_AT }))

/** The owner's cap on model spend. It has no default in code: without this row every dig is refused. */
export const SEEDED_SETTINGS: readonly NewRowOf<'settings'>[] = [{ key: 'ai.monthly_cap_usd', value: '20', updated_at: SEEDED_AT }]
