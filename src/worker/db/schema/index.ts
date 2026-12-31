// Every table, in the order they can be created and filled (a row's parents come first).
// FROZEN after wave 1: no lane writes a migration (LANES.md).
import { askPicks, askPresets, asks, tasteCorrections } from './asks.ts'
import { aiLedger, digFinds, digs } from './digs.ts'
import { driveTimes } from './drive.ts'
import { checks, parkingSpots, placeSources, placeTags, places, tags } from './places.ts'
import { settings } from './settings.ts'
import { sourceKinds, sourcePulls } from './sources.ts'
import { cards, startPoints, walks } from './walks.ts'

export * from './asks.ts'
export * from './digs.ts'
export * from './drive.ts'
export * from './places.ts'
export * from './settings.ts'
export * from './sources.ts'
export * from './walks.ts'
export type { YesNo } from './helpers.ts'

/** Every table by its name in the database, parents before children. */
export const TABLES = {
  settings,
  tags,
  places,
  parking_spots: parkingSpots,
  place_tags: placeTags,
  place_sources: placeSources,
  checks,
  start_points: startPoints,
  walks,
  cards,
  drive_times: driveTimes,
  source_kinds: sourceKinds,
  source_pulls: sourcePulls,
  asks,
  ask_picks: askPicks,
  ask_presets: askPresets,
  taste_corrections: tasteCorrections,
  digs,
  dig_finds: digFinds,
  ai_ledger: aiLedger,
} as const

export type TableName = keyof typeof TABLES
export const TABLE_NAMES = Object.keys(TABLES) as TableName[]
