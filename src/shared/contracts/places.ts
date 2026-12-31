// Places: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
//
// A place's name is never in a web address: a search travels in a body.
import { z } from 'zod'
import { Access, Day, Dogs, Id, IsolatedGuess, Lack, LandKind, Lat, LatLon, Lon, Moment, ParkingKind, ParkingSpotView, PlaceState, Rating, RetiredReason, SourceKey, Tag, TagSlug, WalkOrigin } from './core.ts'

/** The body of `POST /api/v1/places/search`. What is left out does not narrow the list. */
export const PlaceSearch = z.object({
  /** Words the name must hold, in any order. */
  text: z.string().max(200).default(''),
  /** Empty means every state but `retired`, which shows only when it is asked for. */
  states: z.array(PlaceState).max(4).default([]),
  /** Places with any of these. */
  tags: z.array(TagSlug).max(24).default([]),
  /** Places that any of these sources knows. */
  sources: z.array(SourceKey).max(12).default([]),
  walked: z.boolean().nullable().default(null),
  /** Only places that have another close by under a different name. */
  doubles: z.boolean().default(false),
  /** `next` of the answer before, for the places after those. */
  cursor: Id.nullable().default(null),
  limit: z.number().int().min(1).max(100).default(30),
})
export type PlaceSearch = z.infer<typeof PlaceSearch>

/** A place as a row of a list. */
export const PlaceRowView = z.object({
  id: Id,
  name: z.string(),
  summary: z.string().nullable(),
  state: PlaceState,
  retired_reason: RetiredReason.nullable(),
  access: Access,
  dogs: Dogs,
  walked: z.boolean(),
  /** Slugs, in the order the tags are shown. */
  tags: z.array(TagSlug),
})
export type PlaceRowView = z.infer<typeof PlaceRowView>

export const PlaceSearchAnswer = z.object({
  places: z.array(PlaceRowView),
  /** The cursor of the next page. Null when this is the last. */
  next: Id.nullable(),
})
export type PlaceSearchAnswer = z.infer<typeof PlaceSearchAnswer>

/** `GET /api/v1/places/counts`: how many the list holds. A retired place counts only as retired. */
export const PlaceCounts = z.object({
  states: z.object({ unlocated: z.number().int(), candidate: z.number().int(), checked: z.number().int(), retired: z.number().int() }),
  walked: z.number().int(),
  /** Places that have another close by under a different name. */
  doubles: z.number().int(),
  /** Every tag that can be filtered on, in its order. */
  tags: z.array(Tag.pick({ slug: true, label: true }).extend({ count: z.number().int() })),
  sources: z.array(z.object({ source: SourceKey, count: z.number().int() })),
})
export type PlaceCounts = z.infer<typeof PlaceCounts>

// ---------------------------------------------------------------------------------------------
// One place
// ---------------------------------------------------------------------------------------------

/** Where a fact came from: whose word it is, when it was last checked, and what stands behind it. */
export const PlaceEvidence = z.object({
  source: SourceKey,
  checked_at: Moment,
  /** Only ever a web address. */
  evidence_url: z.string().nullable(),
  evidence_note: z.string().nullable(),
})
export type PlaceEvidence = z.infer<typeof PlaceEvidence>

export const PlaceSpot = ParkingSpotView.extend({
  /** Whether it counts: it is there, and a person can walk from it to the place. */
  counts: z.boolean(),
  /** The one a pick shows. */
  shown: z.boolean(),
  /** Whose word it is that a person can walk from it. */
  said_by: SourceKey,
  evidence_url: z.string().nullable(),
  evidence_note: z.string().nullable(),
})
export type PlaceSpot = z.infer<typeof PlaceSpot>

/** `GET /api/v1/places/:id`: a place with all that is known of it and who says so. */
export const PlaceView = z.object({
  id: Id,
  name: z.string(),
  summary: z.string().nullable(),
  lat: Lat.nullable(),
  lon: Lon.nullable(),
  state: PlaceState,
  retired_reason: RetiredReason.nullable(),
  /** The place a duplicate turned out to be. */
  merged_into: z.object({ id: Id, name: z.string() }).nullable(),
  access: Access,
  dogs: Dogs,
  dogs_note: z.string().nullable(),
  land_kind: LandKind.nullable(),
  walk_m: z.number().int().nullable(),
  isolated: IsolatedGuess,
  standout: z.boolean(),
  source: SourceKey,
  tags: z.array(Tag.pick({ slug: true, label: true })),
  spots: z.array(PlaceSpot),
  /** For each fact that is known, who says so. A fact nobody has looked up is null. */
  evidence: z.object({
    location: PlaceEvidence.nullable(),
    access: PlaceEvidence.nullable(),
    dogs: PlaceEvidence.nullable(),
    'walk-m': PlaceEvidence.nullable(),
    isolated: PlaceEvidence.nullable(),
  }),
  /** Every source that knows it, with its own name for it and a link to its record. */
  sources: z.array(z.object({ source: SourceKey, name: z.string().nullable(), url: z.string().nullable(), last_seen_at: Moment })),
  walks: z.array(z.object({ id: Id, walked_on: Day.nullable(), origin: WalkOrigin, memo: z.string().nullable(), rating: Rating.nullable() })),
  /** Close by under another name, the nearest first. They may be one place. */
  near: z.array(z.object({ id: Id, name: z.string(), distance_m: z.number().int() })),
  /** What the check still lacks before it can be `checked`. */
  lacks: z.array(Lack),
  /** Whether an ask may pick it, by the one rule. A walked place that is pickable is an already been. */
  pickable: z.boolean(),
})
export type PlaceView = z.infer<typeof PlaceView>

// ---------------------------------------------------------------------------------------------
// The owner's own word. Each of these answers with the place as it is then, as a `PlaceView`.
// ---------------------------------------------------------------------------------------------

const Name = z.string().trim().min(1).max(200)
const Line = z.string().trim().max(500)

/** The body of `POST /api/v1/places`. With no point the place has no location yet. */
export const NewPlaceBody = z.object({ name: Name, point: LatLon.nullable().default(null) })
export type NewPlaceBody = z.infer<typeof NewPlaceBody>

/** The body of `PATCH /api/v1/places/:id`. What is left out stays as it is. */
export const EditPlace = z.object({
  name: Name.optional(),
  /** Empty for none. As long as a seed may give it (contracts/seed.ts). */
  summary: z.string().trim().max(4000).optional(),
  /** All of them. Only a tag that has a row. */
  tags: z.array(TagSlug).max(24).optional(),
  point: LatLon.optional(),
  walk_m: z.number().int().min(200).max(100_000).optional(),
  /** `private` takes the place off the list for good. The note says how the owner knows. */
  access: z.object({ value: Access, note: Line.min(1) }).optional(),
  dogs: z.object({ value: Dogs, note: Line.default('') }).optional(),
  standout: z.boolean().optional(),
})
export type EditPlace = z.infer<typeof EditPlace>

/** The body of `POST /api/v1/places/:id/parking-spots`: a spot the owner knows works. */
export const NewSpotBody = LatLon.extend({ kind: ParkingKind, note: Line.default('') })
export type NewSpotBody = z.infer<typeof NewSpotBody>

/** The body of `PATCH /api/v1/places/:id/parking-spots/:spotId`. */
export const EditSpot = z.object({
  /** `works`: the owner parked there and walked in, which also clears a flag. */
  state: z.enum(['works', 'gone']).optional(),
  /** The one the owner would rather use. */
  preferred: z.literal(true).optional(),
  /** Where the walk starts from the spot. Null for no such point. */
  way_in: LatLon.extend({ note: Line.default('') }).nullable().optional(),
})
export type EditSpot = z.infer<typeof EditSpot>

/** The body of `POST /api/v1/places/:id/retire`. A duplicate names the place it turned out to be. */
export const RetirePlace = z.discriminatedUnion('reason', [
  z.object({ reason: z.enum(['gone', 'private']), note: Line.default('') }), //
  z.object({ reason: z.literal('duplicate'), into: Id }),
])
export type RetirePlace = z.infer<typeof RetirePlace>
