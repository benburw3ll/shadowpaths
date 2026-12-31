// The dig: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
import { z } from 'zod'
import { Access, AiMode, Ask, DigStatus, Dogs, Id, Lack, Lat, Lon, PARKING_KINDS, ParkingKind, StateKey } from './core.ts'

// ---------------------------------------------------------------------------------------------
// The money (docs/adr/0006, decision 5)
// ---------------------------------------------------------------------------------------------

/**
 * Why a dig does not start. The first four are ADR 0006's. The others stop a dig that could only
 * waste money or fail: the model has no price (its rule 6), the batch way is not built, the key is
 * not placed, or no state is on, so every find would be dropped.
 */
export const DIG_REFUSALS = ['cap', 'busy', 'reserve', 'no-provider-limit', 'no-price', 'no-batch', 'no-key', 'no-states'] as const
export const DigRefusal = z.enum(DIG_REFUSALS)
export type DigRefusal = z.infer<typeof DigRefusal>

const MicroUsd = z.number().int().min(0)

/** The answer of `GET /api/v1/digs/budget`. Money is in millionths of a dollar. */
export const DigBudget = z.object({
  /** The calendar month in UTC, as `YYYY-MM`. */
  month: z.string(),
  /** Null when the cap is missing or can't be read: every dig is then refused. */
  cap_micro_usd: MicroUsd.nullable(),
  /** This month's spend, with what is held for a request that has no answer yet. */
  spent_micro_usd: MicroUsd,
  left_micro_usd: MicroUsd,
  /** What one whole dig may cost. */
  reserve_micro_usd: MicroUsd,
  /** What a dig has cost on average. Null until one has been paid for. */
  average_micro_usd: MicroUsd.nullable(),
  /** About how many digs are left at that average. Null until there is one. */
  about_digs: z.number().int().min(0).nullable(),
  mode: AiMode,
  /** Why a dig would be refused right now, or null when it would start. */
  refusal: DigRefusal.nullable(),
  /** The dig that is under way, when the refusal is `busy`. */
  running_id: Id.nullable(),
  /** The last dig that ended, or null when none has. */
  last_id: Id.nullable(),
})
export type DigBudget = z.infer<typeof DigBudget>

// ---------------------------------------------------------------------------------------------
// What a dig brings back (docs/adr/0006, decisions 3 and 4)
// ---------------------------------------------------------------------------------------------

/** A web address, and nothing a page could run. */
const PageUrl = z.url({ protocol: /^https?$/ }).max(2000)

export const DigPage = z.object({ url: PageUrl, title: z.string().max(300) })
export type DigPage = z.infer<typeof DigPage>

/** The parking a find claims. It is the model's word, so on its own it never counts. */
export const ClaimedParking = z.object({
  lat: Lat,
  lon: Lon,
  kind: z.enum([...PARKING_KINDS, 'unknown']),
  note: z.string().max(500),
  page: PageUrl.nullable(),
})
export type ClaimedParking = z.infer<typeof ClaimedParking>

/** One find, as the model returns it. Every field is a claim: code checks it before it counts. */
export const DigFind = z.object({
  name: z.string().trim().min(1).max(120),
  what_is_there: z.string().trim().min(1).max(600),
  /** One of the kinds the request asked for, by its label. */
  kind: z.string(),
  lat: Lat,
  lon: Lon,
  parking: ClaimedParking.nullable(),
  access_claim: Access,
  access_page: PageUrl.nullable(),
  access_note: z.string().max(500),
  dogs_claim: Dogs,
  dogs_page: PageUrl.nullable(),
  pages: z.array(DigPage).min(1).max(5),
})
export type DigFind = z.infer<typeof DigFind>

/**
 * Why a find is dropped. The first four are ADR 0006's checks 1 to 4. `not-checked`: the map or the
 * drive time could not be read, and what can't be checked is dropped (hard rule 7). `private`: it
 * is private land, so it is kept as a retired place and never shown.
 */
export const DIG_DROPS = ['bad-shape', 'no-evidence', 'no-location', 'out-of-range', 'not-checked', 'private'] as const
export const DigDrop = z.enum(DIG_DROPS)
export type DigDrop = z.infer<typeof DigDrop>

/**
 * Why a dig that started ended with nothing. `reserve` and `cap` are the ledger's word in the
 * middle of a dig; the rest is how the model's turn ended.
 */
export const DIG_FAILURES = ['model-error', 'timeout', 'max-tokens', 'refusal', 'schema', 'paused', 'bad-answer', 'interrupted'] as const
export const DigFailure = z.enum(DIG_FAILURES)
export type DigFailure = z.infer<typeof DigFailure>

/** The rough box a dig sends out, and the states it names. */
export const DigRegion = z.object({ south: z.number(), west: z.number(), north: z.number(), east: z.number(), states: z.array(StateKey) })
export type DigRegion = z.infer<typeof DigRegion>

// ---------------------------------------------------------------------------------------------
// The press, and what the screen shows (docs/adr/0006, decisions 4 and 9)
// ---------------------------------------------------------------------------------------------

/** The body of `POST /api/v1/digs`: the ask as it was made, and its id when it is stored. */
export const NewDig = z.object({ ask: Ask, ask_id: Id.nullable() })
export type NewDig = z.infer<typeof NewDig>

/** The dig that started, or why none did. */
export const DigStarted = z.object({ id: Id, refusal: DigRefusal.nullable() })
export type DigStarted = z.infer<typeof DigStarted>

/** A find that became a place, as the place stands now. */
export const DigPlace = z.object({
  place_id: Id,
  name: z.string(),
  what_is_there: z.string().nullable(),
  tag: z.string().nullable(),
  /** The kind of a parking spot that counts, or null. */
  parking: ParkingKind.nullable(),
  access: Access,
  dogs: Dogs,
  lacks: z.array(Lack),
})
export type DigPlace = z.infer<typeof DigPlace>

/** One dig. What it dropped is a count for each reason, with no name and no link (hard rule 7). */
export const Dig = z.object({
  id: Id,
  ask_id: Id.nullable(),
  status: DigStatus,
  /** Why it failed, or null. */
  failure: z.union([DigFailure, DigRefusal]).nullable(),
  created_at: z.string(),
  finished_at: z.string().nullable(),
  cost_micro_usd: MicroUsd,
  checked: z.array(DigPlace),
  candidates: z.array(DigPlace),
  known: z.number().int().min(0),
  dropped: z.array(z.object({ reason: DigDrop, count: z.number().int().min(1) })),
  /** A checked find fits the ask it was dug for, so asking again may bring it back. */
  fits: z.boolean(),
})
export type Dig = z.infer<typeof Dig>

/** The answer of `GET /api/v1/digs/:id` and `/latest`. Null: there has been no dig yet. */
export const DigAnswer = z.object({ dig: Dig.nullable() })
export type DigAnswer = z.infer<typeof DigAnswer>
