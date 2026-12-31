// The shapes every feature shares. FROZEN after wave 1: a feature's own shapes go in its own
// `contracts/<name>.ts`. Each stored choice below is spelled as `AGENTS.md` "Terms" and
// `docs/adr/0003-place-model.md` spell it, and the database's CHECK for its column is built from
// the same list (`src/worker/db/schema/`), so the two can't drift.
import { z } from 'zod'

// ---------------------------------------------------------------------------------------------
// Stored choices: lower case with hyphens (ADR 0003, decision 1)
// ---------------------------------------------------------------------------------------------

/** A place's state (ADR 0003, decision 9). Only `checked` can be a pick. */
export const PLACE_STATES = ['unlocated', 'candidate', 'checked', 'retired'] as const
export const PlaceState = z.enum(PLACE_STATES)
export type PlaceState = z.infer<typeof PlaceState>

/** Why a place is retired. Set exactly when the state is `retired`. */
export const RETIRED_REASONS = ['never-again', 'private', 'gone', 'duplicate'] as const
export const RetiredReason = z.enum(RETIRED_REASONS)
export type RetiredReason = z.infer<typeof RetiredReason>

/** Whether the owner may be there. Only `walkable` is picked; `private` is never suggested. */
export const ACCESS_VALUES = ['walkable', 'view-only', 'unknown', 'private'] as const
export const Access = z.enum(ACCESS_VALUES)
export type Access = z.infer<typeof Access>

/** Whether dogs are allowed. `banned` is never picked; `unknown` is shown as unknown. */
export const DOGS_VALUES = ['allowed', 'banned', 'unknown'] as const
export const Dogs = z.enum(DOGS_VALUES)
export type Dogs = z.infer<typeof Dogs>

/** What the sources suggest about isolated (ADR 0003, decision 12). */
export const ISOLATED_GUESSES = ['yes', 'no', 'unknown'] as const
export const IsolatedGuess = z.enum(ISOLATED_GUESSES)
export type IsolatedGuess = z.infer<typeof IsolatedGuess>

/** What the owner's cards found about isolated. Empty until a card has a people answer. */
export const ISOLATED_CARDS = ['yes', 'no'] as const
export const IsolatedCards = z.enum(ISOLATED_CARDS)
export type IsolatedCards = z.infer<typeof IsolatedCards>

/** The kind of land, which the dogs rule is read from (ADR 0004, decision 6). */
export const LAND_KINDS = [
  'state-park',
  'state-forest',
  'state-wildlife-area',
  'state-natural-area',
  'state-trail',
  'national-forest',
  'army-corps',
  'national-park',
  'national-wildlife-refuge',
  'county-park',
  'city-park',
  'regional-park',
  'public-way',
  'other',
] as const
export const LandKind = z.enum(LAND_KINDS)
export type LandKind = z.infer<typeof LandKind>

/** The kind of a parking spot. Always shown. */
export const PARKING_KINDS = ['lot', 'street', 'pull-off'] as const
export const ParkingKind = z.enum(PARKING_KINDS)
export type ParkingKind = z.infer<typeof ParkingKind>

/** A parking spot's state. `flagged`: a card said the parking was bad, and it waits for a recheck. */
export const PARKING_STATES = ['ok', 'flagged', 'gone'] as const
export const ParkingState = z.enum(PARKING_STATES)
export type ParkingState = z.infer<typeof ParkingState>

/** How it is known that a person can walk from the spot to the place. `unknown` never counts. */
export const REACH_VALUES = ['adjacent', 'routed', 'confirmed', 'unknown'] as const
export const Reach = z.enum(REACH_VALUES)
export type Reach = z.infer<typeof Reach>

/** The facts a `checks` row can be about. `state` is a retirement, or the owner bringing a place back. */
export const CHECK_FACTS = ['location', 'parking', 'reach', 'access', 'dogs', 'walk-m', 'isolated', 'state'] as const
export const CheckFact = z.enum(CHECK_FACTS)
export type CheckFact = z.infer<typeof CheckFact>

export const TAG_ADDED_BY = ['list', 'owner'] as const
export const TagAddedBy = z.enum(TAG_ADDED_BY)
export type TagAddedBy = z.infer<typeof TagAddedBy>

export const START_POINT_KINDS = ['home', 'address'] as const
export const StartPointKind = z.enum(START_POINT_KINDS)
export type StartPointKind = z.infer<typeof StartPointKind>

/** Where a walk came from: logged in the app, or the one-time seed. */
export const WALK_ORIGINS = ['log', 'seed'] as const
export const WalkOrigin = z.enum(WALK_ORIGINS)
export type WalkOrigin = z.infer<typeof WalkOrigin>

export const RATINGS = ['loved', 'fine', 'never-again'] as const
export const Rating = z.enum(RATINGS)
export type Rating = z.infer<typeof Rating>

export const CARD_PARKING = ['as-described', 'bad'] as const
export const CardParking = z.enum(CARD_PARKING)
export type CardParking = z.infer<typeof CardParking>

export const CARD_PEOPLE = ['empty', 'a-few', 'crowded'] as const
export const CardPeople = z.enum(CARD_PEOPLE)
export type CardPeople = z.infer<typeof CardPeople>

/** How a drive time was worked out. An estimate is always marked "about". */
export const DRIVE_METHODS = ['routed', 'estimate'] as const
export const DriveMethod = z.enum(DRIVE_METHODS)
export type DriveMethod = z.infer<typeof DriveMethod>

export const SOURCE_PULL_STATUSES = ['running', 'paused', 'done'] as const
export const SourcePullStatus = z.enum(SOURCE_PULL_STATUSES)
export type SourcePullStatus = z.infer<typeof SourcePullStatus>

/** What a place shown for an ask was shown as. */
export const ASK_PICK_ROLES = ['pick', 'wildcard', 'already-been', 'extra'] as const
export const AskPickRole = z.enum(ASK_PICK_ROLES)
export type AskPickRole = z.infer<typeof AskPickRole>

export const TASTE_VERDICTS = ['more', 'less', 'neutral'] as const
export const TasteVerdict = z.enum(TASTE_VERDICTS)
export type TasteVerdict = z.infer<typeof TasteVerdict>

export const DIG_STATUSES = ['queued', 'running', 'checking', 'done', 'failed', 'refused'] as const
export const DigStatus = z.enum(DIG_STATUSES)
export type DigStatus = z.infer<typeof DigStatus>

export const DIG_FIND_OUTCOMES = ['checked', 'candidate', 'known', 'dropped'] as const
export const DigFindOutcome = z.enum(DIG_FIND_OUTCOMES)
export type DigFindOutcome = z.infer<typeof DigFindOutcome>

/** The two ways a dig may call the model (ADR 0006, decision 9). Only `direct` is wired. */
export const AI_MODES = ['direct', 'batch'] as const
export const AiMode = z.enum(AI_MODES)
export type AiMode = z.infer<typeof AiMode>

export const AI_LEDGER_STATES = ['pending', 'settled'] as const
export const AiLedgerState = z.enum(AI_LEDGER_STATES)
export type AiLedgerState = z.infer<typeof AiLedgerState>

// ---------------------------------------------------------------------------------------------
// Source keys (ADR 0003, decision 1; ADR 0004, decision 1)
// ---------------------------------------------------------------------------------------------

/** The four source keys that are not data sets. */
export const OWN_SOURCES = ['seed', 'owner', 'dig', 'card'] as const
export type OwnSource = (typeof OWN_SOURCES)[number]

/** The data sets' keys. A state agency's key is `<state>-<agency>`, such as `zz-parks`. */
export const DATA_SOURCES = ['osm', 'padus', 'wikidata', 'nrhp', 'gnis'] as const

/** Any source key: lower case words joined by hyphens. The list is open because of state agencies. */
export const SourceKey = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'a source key is lower case words joined by hyphens')
export type SourceKey = z.infer<typeof SourceKey>

/**
 * How much a source's word counts when two disagree about one fact (ADR 0004, decision 5): the
 * owner always wins, a card outranks any data set, and data sets are equal here (the recipe of
 * ADR 0004 decides between them before it writes).
 */
export function sourceRank(source: string): 3 | 2 | 1 {
  if (source === 'owner') return 3
  if (source === 'card') return 2
  return 1
}

// ---------------------------------------------------------------------------------------------
// Small shared values
// ---------------------------------------------------------------------------------------------

/** A UUID version 7 in lower case, made by whoever creates the row (`src/shared/ids.ts`). */
export const Id = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, 'an id is a UUID version 7 in lower case')
export type Id = z.infer<typeof Id>

/** A moment: ISO 8601 in UTC, ending in Z. */
export const Moment = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/, 'a moment is ISO 8601 in UTC, ending in Z')
export type Moment = z.infer<typeof Moment>

/** A calendar day as the owner's device showed it. No time zone is stored or assumed. */
export const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a day is YYYY-MM-DD')
export type Day = z.infer<typeof Day>

export const Lat = z.number().min(-90).max(90)
export const Lon = z.number().min(-180).max(180)

/** A point: WGS 84, in degrees. */
export const LatLon = z.object({ lat: Lat, lon: Lon })
export type LatLon = z.infer<typeof LatLon>

/** A tag's slug: lower case words joined by hyphens. Tags are rows, never code. */
export const TagSlug = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
export type TagSlug = z.infer<typeof TagSlug>

/** A state's key: a lower-case postal code. The invented state is `zz`. */
export const StateKey = z.string().regex(/^[a-z]{2}$/, 'a state key is a lower-case postal code')
export type StateKey = z.infer<typeof StateKey>

// ---------------------------------------------------------------------------------------------
// The rows several features read (the API's one error shape is in ./errors.ts)
// ---------------------------------------------------------------------------------------------

export const Tag = z.object({
  slug: TagSlug,
  label: z.string(),
  sort: z.number().int(),
  active: z.boolean(),
  added_by: TagAddedBy,
})
export type Tag = z.infer<typeof Tag>

/** A start point as the API answers it. It is never in a web address, a log or an error message. */
export const StartPoint = z.object({
  id: Id,
  kind: StartPointKind,
  label: z.string(),
  address_text: z.string().nullable(),
  lat: Lat,
  lon: Lon,
  active: z.boolean(),
  created_at: Moment,
})
export type StartPoint = z.infer<typeof StartPoint>

/** A parking spot as a pick, a place page and the walk form show it. */
export const ParkingSpotView = z.object({
  id: Id,
  place_id: Id,
  lat: Lat,
  lon: Lon,
  kind: ParkingKind,
  state: ParkingState,
  reach: Reach,
  walk_to_place_m: z.number().int().nullable(),
  entrance_lat: Lat.nullable(),
  entrance_lon: Lon.nullable(),
  entrance_note: z.string().nullable(),
  preferred: z.boolean(),
  note: z.string().nullable(),
  source: SourceKey,
  checked_at: Moment,
})
export type ParkingSpotView = z.infer<typeof ParkingSpotView>

/** The place's isolated answer: the cards win, else the guess (ADR 0003, decision 12). */
export function isolatedAnswer(place: { isolated_guess: IsolatedGuess; isolated_cards: IsolatedCards | null }): IsolatedGuess {
  return place.isolated_cards ?? place.isolated_guess
}

// ---------------------------------------------------------------------------------------------
// Ask, version 1 (issue #26; `docs/adr/0007` records it)
// ---------------------------------------------------------------------------------------------

/**
 * One request for a walk: dials and chips, never a model call. `tags` empty means any kind.
 * It is stored as text (`asks.ask_json`, `ask_presets.ask_json`, `digs.ask_json`), so another
 * answer to "how an ask is made" is a new version here and no column.
 */
export const Ask = z.object({
  version: z.literal(1),
  start_point_id: Id,
  drive_min: z.number().int().min(5).max(600),
  walk_min: z.number().int().min(5).max(600),
  tags: z.array(TagSlug).max(24),
  isolated: z.boolean(),
})
export type Ask = z.infer<typeof Ask>

// ---------------------------------------------------------------------------------------------
// Cross-feature calls: the typed stubs of wave 1 (see each `features/<name>/index.ts`)
// ---------------------------------------------------------------------------------------------

/** What `scorePlace()` needs to know about a place. Taste reads no note and no name. */
export const PlaceFacts = z.object({
  place_id: Id,
  tags: z.array(TagSlug),
  land_kind: LandKind.nullable(),
  walk_m: z.number().int().nullable(),
  isolated: IsolatedGuess,
  parking_kind: ParkingKind.nullable(),
})
export type PlaceFacts = z.infer<typeof PlaceFacts>

/**
 * Why a place scored as it did. It is data, not a sentence: `reasonLine()` in
 * `src/app/features/taste/copy.ts` turns it into words. `key` is a signal's key, such as
 * `tag:ruins`, `land:state-forest`, `walk:long`, `isolated:yes` or `parking:pull-off`.
 */
export const TasteReason = z.object({
  key: z.string(),
  from: z.enum(['learned', 'correction']),
  walks: z.number().int().min(0),
  loved: z.number().int().min(0),
  verdict: TasteVerdict.optional(),
  example: z.string().optional(),
})
export type TasteReason = z.infer<typeof TasteReason>

export const TasteScore = z.object({
  score: z.number(),
  reasons: z.array(TasteReason).max(2),
})
export type TasteScore = z.infer<typeof TasteScore>

/** A point the check is asked about. It need not be a place yet (a dig's find is not). */
export const AssessPoint = z.object({
  ref: z.string(),
  name: z.string().nullable(),
  kind: z.string().nullable(),
  lat: Lat,
  lon: Lon,
})
export type AssessPoint = z.infer<typeof AssessPoint>

/** What the check lacks before a place can be `checked` (ADR 0003, decision 9). */
export const LACKS = ['location', 'parking', 'access', 'dogs', 'walk-m'] as const
export const Lack = z.enum(LACKS)
export type Lack = z.infer<typeof Lack>

/** A parking spot the check found for a point, before it is a row. */
export const AssessedSpot = z.object({
  lat: Lat,
  lon: Lon,
  kind: ParkingKind,
  reach: Reach,
  walk_to_place_m: z.number().int().nullable(),
  entrance_lat: Lat.nullable(),
  entrance_lon: Lon.nullable(),
  entrance_note: z.string().nullable(),
  note: z.string().nullable(),
  source: SourceKey,
  source_ref: z.string().nullable(),
  on_fast_road: z.boolean(),
})
export type AssessedSpot = z.infer<typeof AssessedSpot>

/** One fact the check worked out, with where it came from (hard rule 7). */
export const AssessedFact = z.object({
  value: z.string(),
  source: SourceKey,
  evidence_url: z.string().nullable(),
  evidence_note: z.string().nullable(),
})
export type AssessedFact = z.infer<typeof AssessedFact>

/** What the check would find for one point. `assessPlaces()` writes nothing. */
export const Assessment = z.object({
  ref: z.string(),
  /** False when the map could not be read: the point is "not checked", never "fine". */
  checked: z.boolean(),
  /** The map has, within 300 m, a feature with a like name or of the kind claimed. */
  resolves: z.boolean(),
  /** The state's key the point lies in, when it lies in a state that is on. */
  state_key: StateKey.nullable(),
  spots: z.array(AssessedSpot),
  access: AssessedFact.nullable(),
  dogs: AssessedFact.nullable(),
  dogs_note: z.string().nullable(),
  land_kind: LandKind.nullable(),
  walk_m: AssessedFact.nullable(),
  isolated_guess: IsolatedGuess,
  standout: z.boolean(),
  lacks: z.array(Lack),
})
export type Assessment = z.infer<typeof Assessment>

/** What `checkOnePlace()` answers, and `POST /api/v1/check/places/:id` with it. */
export const CheckResult = z.object({
  place_id: Id,
  state: PlaceState,
  retired_reason: RetiredReason.nullable(),
  lacks: z.array(Lack),
  /** False when the map or the land data could not be read; nothing was changed. */
  checked: z.boolean(),
})
export type CheckResult = z.infer<typeof CheckResult>

/** Minutes of driving to one point, and how they were worked out. */
export const DriveMinutes = z.object({
  ref: z.string(),
  drive_min: z.number().int().min(0),
  drive_m: z.number().int().nullable(),
  method: DriveMethod,
})
export type DriveMinutes = z.infer<typeof DriveMinutes>

/** A point with the caller's own key for it. */
export const RefPoint = z.object({ ref: z.string(), lat: Lat, lon: Lon })
export type RefPoint = z.infer<typeof RefPoint>
