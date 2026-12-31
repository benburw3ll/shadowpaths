// Reading and writing the settings table (docs/adr/0001, decision 11). FROZEN after wave 1.
// The keys, their checks and their defaults are in src/shared/settings/.
import { SETTING_KEYS, type SettingKey, type SettingRead, type SettingValue, type Settings, readSetting, settingDef } from '../../shared/settings/index.ts'
import type { Db, Write } from '../core/writes.ts'

/** Every setting, each with its row's value or its default. One small query. */
export async function loadSettings(db: Db): Promise<Settings> {
  const rows = await storedSettings(db)
  return Object.fromEntries(SETTING_KEYS.map((key) => [key, readSetting(key, rows.get(key))])) as Settings
}

/** One setting. When you need more than one, `loadSettings()` is a single query too. */
export async function loadSetting<K extends SettingKey>(db: Db, key: K): Promise<SettingRead<K>> {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>()
  return readSetting(key, row?.value)
}

/** The rows as they are stored: the key and its JSON. */
export async function storedSettings(db: Db): Promise<Map<string, string>> {
  const { results } = await db.prepare('SELECT key, value FROM settings').bind().all<{ key: string; value: string }>()
  return new Map(results.map((row) => [row.key, row.value]))
}

/** The write that stores a setting. It throws a ZodError when the value does not pass its check. */
export function settingWrite<K extends SettingKey>(key: K, value: SettingValue<K>, at: string): Write {
  const checked = settingDef(key).schema.parse(value)
  return {
    sql: 'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    params: [key, JSON.stringify(checked), at],
  }
}
