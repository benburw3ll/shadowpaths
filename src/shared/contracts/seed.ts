// The seed: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
import { z } from 'zod'
import { Access, Day, Dogs, Id, Lat, Lon, PlaceState, Rating, RetiredReason, TagSlug } from './core.ts'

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

// ---------------------------------------------------------------------------------------------
// The review: which of the places already known were walked, and where each one is
// ---------------------------------------------------------------------------------------------

/**
 * One record of the seed and the place it stands for now. After a match is accepted that is the
 * matched place, so the number of records never changes.
 */
export const SeedPlace = z.object({
  /** The record's own key, which is its key in a list too: two records can be one place. */
  ref: z.string(),
  /** What the seed calls it. */
  name: z.string(),
  place: z.object({
    id: Id,
    name: z.string(),
    state: PlaceState,
    retired_reason: RetiredReason.nullable(),
    /** Whether it is on the map. */
    located: z.boolean(),
  }),
  /** The walk a tick stands for, or null. A walk logged in the app is not this one. */
  tick: z.object({ walked_on: Day.nullable(), rating: Rating.nullable() }).nullable(),
  /** Walks logged in the app. They change in the walk log, never here. */
  logged: z.number().int(),
  /** The rating of the last logged walk. */
  logged_rating: Rating.nullable(),
  /** Places on the map with the same name, which it may be. Null in the answer to a tick, which changes none. */
  matches: z.number().int().nullable(),
})
export type SeedPlace = z.infer<typeof SeedPlace>

export const isWalked = (seed: Pick<SeedPlace, 'tick' | 'logged'>): boolean => seed.tick !== null || seed.logged > 0

/**
 * Nothing is left to say about it: it is on the map, out for good, or walked with no place that it
 * may be. A match that turns up later opens it again, since a place walked under a name alone could
 * else be offered as new.
 */
export const isSettled = (seed: SeedPlace): boolean => !seed.matches && (seed.place.located || seed.place.state === 'retired' || isWalked(seed))

/** `GET /api/v1/seed/places`. */
export const SeedPlacesAnswer = z.object({ places: z.array(SeedPlace) })
export type SeedPlacesAnswer = z.infer<typeof SeedPlacesAnswer>

/** The body of `PUT /api/v1/seed/places/:id/walked`, which answers with `SeedPlacesAnswer` for that place. */
export const SetWalked = z.object({
  walked: z.boolean(),
  /** Left out, the rating stays as it is. Null takes it away. */
  rating: Rating.nullable().optional(),
  /** Only to put back a tick that was taken away. A new tick has no day. */
  walked_on: Day.nullable().optional(),
})
export type SetWalked = z.infer<typeof SetWalked>

/** A place on the map with the same name as one that is not. */
export const SeedMatch = z.object({
  id: Id,
  name: z.string(),
  summary: z.string().nullable(),
  lat: Lat,
  lon: Lon,
  access: Access,
  dogs: Dogs,
  tags: z.array(TagSlug),
  walked: z.boolean(),
})
export type SeedMatch = z.infer<typeof SeedMatch>

/** `GET /api/v1/seed/places/:id/matches`. */
export const SeedMatchesAnswer = z.object({ matches: z.array(SeedMatch) })
export type SeedMatchesAnswer = z.infer<typeof SeedMatchesAnswer>

/** The body of `POST …/accept-match` ("Same place") and `POST …/refuse-match` ("Not the same"). */
export const MatchChoice = z.object({ place_id: Id })
export type MatchChoice = z.infer<typeof MatchChoice>

/** A walk from the seed that no place is known for. */
export const WalkWithoutPlace = z.object({ id: Id, memo: z.string(), walked_on: Day.nullable(), rating: Rating.nullable() })
export type WalkWithoutPlace = z.infer<typeof WalkWithoutPlace>

/** `GET /api/v1/seed/walks-without-place`, and the answer of `PUT /api/v1/seed/walks/:id/place`. */
export const WalksWithoutPlaceAnswer = z.object({ walks: z.array(WalkWithoutPlace) })
export type WalksWithoutPlaceAnswer = z.infer<typeof WalksWithoutPlaceAnswer>

/** The body of `PUT /api/v1/seed/walks/:id/place`. Null takes the walk off its place again. */
export const AttachWalk = z.object({ place_id: Id.nullable() })
export type AttachWalk = z.infer<typeof AttachWalk>
