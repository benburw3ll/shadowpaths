// The database the migrations make against the tables the code declares, and what a fresh one holds.
import { getTableConfig } from 'drizzle-orm/sqlite-core'
import { describe, expect, it } from 'vitest'
import { env, rowsOf } from '../../../tests/worker/db.ts'
import * as core from '../../shared/contracts/core.ts'
import { SEEDED_SETTINGS, SEEDED_TAGS } from './seeded.ts'
import { TABLES, TABLE_NAMES } from './schema/index.ts'

describe('a fresh database', () => {
  it('has every table and nothing else', async () => {
    const tables = await rowsOf<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'`)
    expect(tables.map((t) => t.name).sort()).toEqual([...TABLE_NAMES].sort())
  })

  it('holds the twelve tags and the monthly cap, and no other row', async () => {
    expect(SEEDED_TAGS).toHaveLength(12)
    expect(await rowsOf('SELECT * FROM tags ORDER BY sort')).toEqual(SEEDED_TAGS)
    expect(await rowsOf('SELECT * FROM settings')).toEqual(SEEDED_SETTINGS)
    for (const table of TABLE_NAMES.filter((name) => name !== 'tags' && name !== 'settings')) {
      expect(await rowsOf(`SELECT 1 FROM ${table}`), table).toEqual([])
    }
  })
})

describe('the declared tables and the migrated ones', () => {
  it.each(TABLE_NAMES)('%s has the same columns', async (table) => {
    const declared = getTableConfig(TABLES[table])
      .columns.map((c) => ({ name: c.name, type: c.getSQLType().toUpperCase(), required: c.notNull }))
      .sort((a, b) => a.name.localeCompare(b.name))
    const migrated = (await rowsOf<{ name: string; type: string; notnull: number }>(`SELECT name, type, "notnull" FROM pragma_table_info('${table}')`))
      .map((c) => ({ name: c.name, type: c.type.toUpperCase(), required: c.notnull === 1 }))
      .sort((a, b) => a.name.localeCompare(b.name))
    expect(migrated).toEqual(declared)
  })

  // Each stored choice: the CHECK in the database against the list the zod enum is made from.
  it.each([
    ['places', 'state', core.PLACE_STATES],
    ['places', 'retired_reason', core.RETIRED_REASONS],
    ['places', 'access', core.ACCESS_VALUES],
    ['places', 'dogs', core.DOGS_VALUES],
    ['places', 'land_kind', core.LAND_KINDS],
    ['places', 'isolated_guess', core.ISOLATED_GUESSES],
    ['places', 'isolated_cards', core.ISOLATED_CARDS],
    ['parking_spots', 'kind', core.PARKING_KINDS],
    ['parking_spots', 'state', core.PARKING_STATES],
    ['parking_spots', 'reach', core.REACH_VALUES],
    ['checks', 'fact', core.CHECK_FACTS],
    ['tags', 'added_by', core.TAG_ADDED_BY],
    ['start_points', 'kind', core.START_POINT_KINDS],
    ['walks', 'origin', core.WALK_ORIGINS],
    ['cards', 'rating', core.RATINGS],
    ['cards', 'parking', core.CARD_PARKING],
    ['cards', 'people', core.CARD_PEOPLE],
    ['drive_times', 'method', core.DRIVE_METHODS],
    ['source_pulls', 'status', core.SOURCE_PULL_STATUSES],
    ['ask_picks', 'role', core.ASK_PICK_ROLES],
    ['taste_corrections', 'verdict', core.TASTE_VERDICTS],
    ['digs', 'status', core.DIG_STATUSES],
    ['digs', 'mode', core.AI_MODES],
    ['dig_finds', 'outcome', core.DIG_FIND_OUTCOMES],
    ['ai_ledger', 'mode', core.AI_MODES],
    ['ai_ledger', 'state', core.AI_LEDGER_STATES],
  ] as const)('%s.%s takes the same values as its zod enum', async (table, column, values) => {
    const [made] = await rowsOf<{ sql: string }>(`SELECT sql FROM sqlite_master WHERE name = '${table}'`)
    const list = new RegExp(`CONSTRAINT "${table}_${column}_check" CHECK\\([^\\n]*"${column}" IN \\(([^)]*)\\)`).exec(made!.sql)
    expect(list?.[1]?.split(', ')).toEqual(values.map((v) => `'${v}'`))
  })
})

describe('what the database itself refuses', () => {
  const point = (id: string, kind: string, active = 1) =>
    env.DB.prepare(`INSERT INTO start_points (id, kind, label, lat, lon, active, created_at) VALUES (?, ?, 'Home', 30.5, -39.5, ?, '2026-12-01T00:00:00.000Z')`).bind(id, kind, active)

  it('a second Home, while an old one and any number of addresses are fine', async () => {
    await point('a', 'home', 0).run()
    await point('b', 'home').run()
    await point('c', 'address').run()
    await point('d', 'address').run()
    await expect(point('e', 'home').run()).rejects.toThrow(/UNIQUE/)
  })

  it('a value outside a stored list, and a row that points at nothing', async () => {
    await expect(point('f', 'cabin').run()).rejects.toThrow(/CHECK/)
    await expect(env.DB.prepare(`INSERT INTO place_sources VALUES ('osm', 'x', 'no-such-place', NULL, NULL, 't', 't')`).run()).rejects.toThrow(/FOREIGN KEY/)
  })
})
