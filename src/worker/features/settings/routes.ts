// Settings: the API for the settings the owner changes on a screen.
// Mounted at /api/v1/settings by ../index.ts. FROZEN after wave 1.
import { Hono } from 'hono'
import { PutSetting, type SettingView, type SettingsAnswer } from '../../../shared/contracts/settings.ts'
import { SETTING_KEYS, type SettingKey, isAiKey, isSettingKey, readSetting, settingDef } from '../../../shared/settings/index.ts'
import { applyWrites } from '../../core/writes.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { badRequest, notFound, refused } from '../../lib/errors.ts'
import { settingWrite, storedSettings } from '../../lib/settings.ts'

export const routes = new Hono<AppEnv>()

function view(key: SettingKey, stored: string | undefined): SettingView {
  return { key, value: readSetting(key, stored) ?? null, stored: stored !== undefined, about: settingDef(key).about, read_only: isAiKey(key) }
}

/** Every setting, each with the value in force. */
routes.get('/', async (c) => {
  const rows = await storedSettings(c.env.DB)
  return c.json({ settings: SETTING_KEYS.map((key) => view(key, rows.get(key))) } satisfies SettingsAnswer)
})

/** Changes one setting. No route in the API changes an `ai.` setting (docs/adr/0006, decision 5). */
routes.put('/:key', async (c) => {
  const key = c.req.param('key')
  if (isAiKey(key)) throw refused("The dig's settings change only by a command on the owner's machine.")
  if (!isSettingKey(key)) throw notFound('There is no such setting.')
  const { value } = await readBody(c, PutSetting)
  const checked = settingDef(key).schema.safeParse(value)
  if (!checked.success) throw badRequest('That value does not fit this setting.')
  const write = settingWrite(key, checked.data as never, new Date().toISOString())
  await applyWrites(c.env.DB, [write])
  return c.json(view(key, write.params[1] as string))
})
