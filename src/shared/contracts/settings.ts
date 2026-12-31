// Settings: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts. The settings
// themselves (keys, checks, defaults) are in ../settings/. FROZEN after wave 1.
import { z } from 'zod'

/** One setting as the API answers it. */
export const SettingView = z.object({
  key: z.string(),
  /** The value in force. Null for one that has no row and no default. */
  value: z.unknown(),
  /** False when the value is the default. */
  stored: z.boolean(),
  /** One line on what it does. */
  about: z.string(),
  /** An `ai.` setting: it shows here and changes only by a command on the owner's machine. */
  read_only: z.boolean(),
})
export type SettingView = z.infer<typeof SettingView>

/** The answer of `GET /api/v1/settings`. */
export const SettingsAnswer = z.object({ settings: z.array(SettingView) })
export type SettingsAnswer = z.infer<typeof SettingsAnswer>

/** The body of `PUT /api/v1/settings/:key`, which answers with the setting's `SettingView`. */
export const PutSetting = z.object({ value: z.unknown() })
export type PutSetting = z.infer<typeof PutSetting>
