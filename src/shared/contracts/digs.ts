// The dig: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
import { z } from 'zod'
import { AiMode } from './core.ts'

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
})
export type DigBudget = z.infer<typeof DigBudget>
