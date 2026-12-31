// How a setting is declared: its key, the check for its value and its default, side by side
// (docs/adr/0001, decision 11). FROZEN after wave 1.
import type { z } from 'zod'

/** One setting that has a default. */
export interface SettingDef<T = unknown> {
  /** The check for the value, applied on every read and every write. */
  schema: z.ZodType<T>
  /** What the setting is when it has no row. Nothing personal is ever a default. */
  default: T
  /** One line on what it does, for the owner and the next builder. */
  about: string
}

/** One setting whose missing row must refuse, because a record says it has no default in code. */
export interface SettingWithoutDefault<T = unknown> {
  schema: z.ZodType<T>
  default: undefined
  about: string
}

export type AnySetting = SettingDef | SettingWithoutDefault

/** Declares one setting. The default is checked against the schema when the module loads. */
export function setting<T>(schema: z.ZodType<T>, fallback: NoInfer<T>, about: string): SettingDef<T> {
  return { schema, default: schema.parse(fallback), about }
}

/** Declares a setting with no default: until it has a row, whatever reads it refuses. */
export function settingWithoutDefault<T>(schema: z.ZodType<T>, about: string): SettingWithoutDefault<T> {
  return { schema, default: undefined, about }
}

/** Declares one area's settings. Every key starts with the area's name and a dot. */
export function defineSettings<const Area extends string, const Defs extends Record<`${Area}.${string}`, AnySetting>>(area: Area, defs: Defs): Defs {
  for (const key of Object.keys(defs)) {
    if (!key.startsWith(`${area}.`) || !/^[a-z]+(\.[a-z0-9_]+)+$/.test(key)) {
      throw new Error(`setting "${key}" must be lower case with dots and start with "${area}."`)
    }
  }
  return defs
}
