// The walk log: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
//
// A place's name, a note and a point travel in a body, never in a path or a query.
import { z } from 'zod'
import { CardParking, CardPeople, Day, Id, LatLon, Moment, ParkingSpotView, PlaceState, Rating, RetiredReason, TagSlug, WalkOrigin } from './core.ts'

const PlaceName = z.string().trim().min(1).max(120)

/**
 * The card. The rating is what makes it a card. Each other answer is always sent, and `null` says
 * the owner did not give one: nothing is assumed from silence.
 */
export const CardAnswers = z.object({
  rating: Rating,
  parking: CardParking.nullable(),
  people: CardPeople.nullable(),
  access_problem: z.boolean().nullable(),
  would_come_back: z.boolean().nullable(),
  /** The owner's own words. No model reads them, and no log line, error or address holds them. */
  note: z
    .string()
    .trim()
    .max(4000)
    .nullable()
    .transform((text) => text || null),
})
export type CardAnswers = z.infer<typeof CardAnswers>

/** "Somewhere new": a name, and a pin when the owner wants one. The device makes the id. */
export const NewWalkPlace = z.object({ id: Id, name: PlaceName, at: LatLon.nullable() })
export type NewWalkPlace = z.infer<typeof NewWalkPlace>

/**
 * The body of `PUT /api/v1/walks/:id`: the whole walk as it should be. The same body sent twice
 * stores nothing new. It names a place in the list or brings a new one, never both.
 */
export const WalkInput = z
  .object({
    /** The day the device showed. Null only for a walk of the seed that has none. */
    walked_on: Day.nullable(),
    place_id: Id.nullable(),
    new_place: NewWalkPlace.nullable(),
    parking_spot_id: Id.nullable(),
    card: CardAnswers,
  })
  .refine((walk) => (walk.place_id === null) !== (walk.new_place === null), { path: ['place_id'] })
export type WalkInput = z.infer<typeof WalkInput>

/** A place as the walk form offers it. */
export const WalkPlace = z.object({
  id: Id,
  name: z.string(),
  state: PlaceState,
  /** Its first tag, for its mark. */
  tag: TagSlug.nullable(),
  /** How many walks point at it. */
  walks: z.number().int(),
  /** When the last of them was logged in the app. */
  last_logged_at: Moment.nullable(),
  /** The spots a person can walk from, the one the place shows first. */
  spots: z.array(ParkingSpotView),
})
export type WalkPlace = z.infer<typeof WalkPlace>

/** The body of `POST /api/v1/walks/place-search`. */
export const PlaceSearchRequest = z.object({ name: PlaceName })
export type PlaceSearchRequest = z.infer<typeof PlaceSearchRequest>

/** Up to ten places that are not retired. */
export const PlaceSearchAnswer = z.object({ places: z.array(WalkPlace) })
export type PlaceSearchAnswer = z.infer<typeof PlaceSearchAnswer>

/** One walk with its place, its parking spot and its card. */
export const WalkView = z.object({
  id: Id,
  walked_on: Day.nullable(),
  origin: WalkOrigin,
  /** A walk of the seed with no place: its own words on what the walk was. */
  memo: z.string().nullable(),
  created_at: Moment,
  place: z
    .object({
      id: Id,
      name: z.string(),
      state: PlaceState,
      retired_reason: RetiredReason.nullable(),
      tag: TagSlug.nullable(),
      lat: LatLon.shape.lat.nullable(),
      lon: LatLon.shape.lon.nullable(),
    })
    .nullable(),
  parking_spot: ParkingSpotView.nullable(),
  card: CardAnswers.nullable(),
})
export type WalkView = z.infer<typeof WalkView>

/** What a card did to its place, in the words of docs/adr/0003, decision 13. */
export const PLACE_CHANGES = [
  'place-retired',
  'place-back',
  'spot-flagged',
  /** No spot is left that a person can walk from. */
  'no-spot-left',
  'spot-cleared',
  'way-in-confirmed',
  'access-unknown',
  'access-back',
  /** It passed the check before, and lacks something now. */
  'needs-check',
  'isolated',
  'not-isolated',
] as const
export const PlaceChange = z.enum(PLACE_CHANGES)
export type PlaceChange = z.infer<typeof PlaceChange>

/** What a save answers: the walk, and what it changed about the place. */
export const WalkSaved = z.object({ walk: WalkView, changes: z.array(PlaceChange) })
export type WalkSaved = z.infer<typeof WalkSaved>

/** What `DELETE /api/v1/walks/:id` answers. Deleting a walk that is gone already is done too. */
export const WalkDeleted = z.object({ id: Id })
export type WalkDeleted = z.infer<typeof WalkDeleted>

/**
 * Where the next page of the list starts: the last walk's day (or `none`) and its id. It goes in the
 * query, so it holds nothing else.
 */
export const WalkCursor = z
  .string()
  .transform((text) => {
    const [day, id] = [text.slice(0, text.indexOf('_')), text.slice(text.indexOf('_') + 1)]
    return { walked_on: day === 'none' ? null : day, id }
  })
  .pipe(z.object({ walked_on: Day.nullable(), id: Id }))
export type WalkCursor = z.infer<typeof WalkCursor>

/** A walk as the list shows it. Its card and its note are read with the walk itself. */
export const WalkInList = z.object({
  id: Id,
  walked_on: Day.nullable(),
  origin: WalkOrigin,
  memo: z.string().nullable(),
  rating: Rating.nullable(),
  place: z.object({ id: Id, name: z.string(), state: PlaceState, tag: TagSlug.nullable(), on_map: z.boolean() }).nullable(),
})
export type WalkInList = z.infer<typeof WalkInList>

/** What `GET /api/v1/walks` answers: up to fifty walks, newest first, with those that have no day last. */
export const WalkList = z.object({
  walks: z.array(WalkInList),
  counts: z.object({ walks: z.number().int(), places: z.number().int() }),
  /** The cursor of the next page, or null on the last one. */
  next: z.string().nullable(),
})
export type WalkList = z.infer<typeof WalkList>

/** A walked place that has a location. */
export const WalkedPlace = z.object({
  id: Id,
  name: z.string(),
  ...LatLon.shape,
  tag: TagSlug.nullable(),
  walks: z.number().int(),
  last_walk_id: Id,
  last_rating: Rating.nullable(),
})
export type WalkedPlace = z.infer<typeof WalkedPlace>

/** What `GET /api/v1/walks/map` answers. */
export const WalkMap = z.object({ places: z.array(WalkedPlace) })
export type WalkMap = z.infer<typeof WalkMap>
