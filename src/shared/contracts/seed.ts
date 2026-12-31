// The seed: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
import { z } from 'zod'
import { Day, Rating } from './core.ts'

// ---------------------------------------------------------------------------------------------
// The seed file, version 1: places already known, loaded once by a command on the owner's machine.
// docs/seed-format.md describes it with an invented example.
// ---------------------------------------------------------------------------------------------

export const SEED_FORMAT = 'shadowpaths-seed'
export const SEED_VERSION = 1

/** What the file itself must be. Its records are checked one at a time, with `SeedRecord`. */
export const SeedFile = z.object({
  format: z.literal(SEED_FORMAT),
  version: z.literal(SEED_VERSION),
  records: z.array(z.unknown()),
})
export type SeedFile = z.infer<typeof SeedFile>

/** Whether a place was walked. `unknown` is what the review screen is for. */
export const SEED_WALKED = ['yes', 'no', 'unknown'] as const
export const SeedWalked = z.enum(SEED_WALKED)
export type SeedWalked = z.infer<typeof SeedWalked>

/** One line of text. A blank one, or null, is the same as leaving it out. */
const line = (longest: number) =>
  z
    .string('must be text')
    .refine((text) => !text.includes('\0'), 'holds a character that can not be stored')
    .transform((text) => text.replace(/\s+/g, ' ').trim())
    .refine((text) => text.length <= longest, `is longer than ${longest} characters`)
const optional = <T extends z.ZodType>(shape: T) => z.preprocess((value) => (value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value), shape.optional())

const degrees = (most: number) => z.number('must be a number').min(-most, 'is not in degrees').max(most, 'is not in degrees')

/** 2026-02-31 has the right shape and is no day. */
function isRealDay(day: string): boolean {
  const date = new Date(`${day}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day)
}

const fields = {
  /** The record's own key in the file, so a second load adds nothing. */
  ref: z.preprocess((value) => (typeof value === 'number' ? String(value) : value), line(200).refine((ref) => ref !== '', 'is empty')),
  name: optional(line(200)),
  /** For a record that is only a note of what the walk was. */
  memo: optional(line(4000)),
  walked: optional(z.enum(SEED_WALKED, 'must be yes, no or unknown')),
  walked_on: optional(z.string('must be a day as YYYY-MM-DD').refine((day) => Day.safeParse(day).success && isRealDay(day), 'must be a day as YYYY-MM-DD')),
  rating: optional(z.enum(Rating.options, 'must be loved, fine or never-again')),
  /** A line on what is there. */
  summary: optional(line(4000)),
  /** Slugs. One that has no row in `tags` is dropped and counted, never added. */
  tags: optional(z.array(z.string('must be text'), 'must be a list').max(50, 'has more than 50 tags')),
  lat: optional(degrees(90)),
  lon: optional(degrees(180)),
}

/**
 * One record. A message says what is wrong and names the field; it never holds what the record says,
 * and whoever shows it adds the record's position.
 */
export const SeedRecord = z
  .object(fields)
  .refine((record) => record.name !== undefined || record.memo !== undefined, 'has neither a name nor a memo')
  .refine((record) => (record.lat === undefined) === (record.lon === undefined), 'has only one of lat and lon')
  .refine((record) => record.walked !== 'no' || (record.rating === undefined && record.walked_on === undefined), 'says it was not walked, and has a rating or a day')
  .refine((record) => record.walked !== 'no' || record.name !== undefined, 'is a note of a walk, and says it was not walked')
  .transform((record) => ({
    ...record,
    tags: record.tags ?? [],
    // Nobody rates or dates a walk that did not happen.
    walked: record.rating !== undefined || record.walked_on !== undefined ? ('yes' as const) : (record.walked ?? 'unknown'),
  }))
export type SeedRecord = z.infer<typeof SeedRecord>

/** The fields a record may have. Anything else is left out and counted. */
export const SEED_FIELDS = Object.keys(fields) as (keyof typeof fields)[]
