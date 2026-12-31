// Every setting the app has: its key, the check for its value and its default (docs/adr/0001,
// decision 11). One file per area: a lane adds keys to its own area's file and never edits this
// one. FROZEN after wave 1.
import { aiSettings } from './ai.ts'
import { askSettings } from './ask.ts'
import type { AnySetting, SettingDef } from './define.ts'
import { driveSettings } from './drive.ts'
import { mapSettings } from './map.ts'
import { sourcesSettings } from './sources.ts'
import { tasteSettings } from './taste.ts'

export const SETTINGS = {
  ...askSettings,
  ...driveSettings,
  ...sourcesSettings,
  ...mapSettings,
  ...aiSettings,
  ...tasteSettings,
}

type Declared = typeof SETTINGS
export type SettingKey = keyof Declared

/** What a setting holds when it has a row that passes its check. */
export type SettingValue<K extends SettingKey> = Declared[K] extends { schema: { _output: infer T } } ? T : never

/** What reading a setting answers: `undefined` only for one that has no default. */
export type SettingRead<K extends SettingKey> = Declared[K] extends SettingDef<infer T> ? T : SettingValue<K> | undefined

/** Every setting, read. `values['ask.max_drive_min']` is a number. */
export type Settings = { [K in SettingKey]: SettingRead<K> }

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[]

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS, key)
}

/** The declaration of a setting, loosely typed, for code that walks every key. */
export function settingDef(key: SettingKey): AnySetting {
  return SETTINGS[key]
}

/** An `ai.` setting changes only by a command on the owner's machine, never through the API. */
export function isAiKey(key: string): boolean {
  return key.trim().toLowerCase().startsWith('ai.')
}

/**
 * Reads a stored value: the JSON text of the row, or null when there is no row. A row that does
 * not pass its check counts as missing, so a bad edit can never widen a limit: a setting with a
 * default falls back to it, and the monthly cap, which has none, refuses.
 */
export function readSetting<K extends SettingKey>(key: K, stored: string | null | undefined): SettingRead<K> {
  const def = settingDef(key)
  if (stored !== null && stored !== undefined) {
    try {
      const parsed = def.schema.safeParse(JSON.parse(stored))
      if (parsed.success) return parsed.data as SettingRead<K>
    } catch {
      // Unreadable JSON counts as no row.
    }
  }
  return def.default as SettingRead<K>
}
