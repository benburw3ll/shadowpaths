// Taste: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
import { z } from 'zod'
import { TasteReason, TasteVerdict } from './core.ts'

/** A reason that names a real walk: the place of the latest loved one behind it. */
export const NamedTasteReason = TasteReason.extend({ example: z.string().optional() })
export type NamedTasteReason = z.infer<typeof NamedTasteReason>

/** The groups of the taste page, in their order. */
export const TASTE_GROUPS = ['tag', 'walk', 'isolated', 'land', 'parking'] as const
export const TasteGroup = z.enum(TASTE_GROUPS)
export type TasteGroup = z.infer<typeof TasteGroup>

/** What the cards say of a signal, in one word: likes, leans to, no view yet, leans away, avoids. */
export const LEANS = ['likes', 'leans-to', 'none', 'leans-away', 'avoids'] as const
export const Lean = z.enum(LEANS)
export type Lean = z.infer<typeof Lean>

/** One signal as the taste page shows it. */
export const SignalView = z.object({
  key: z.string(),
  group: TasteGroup,
  /** A tag's own label. The app has the words for the rest. */
  label: z.string().nullable(),
  /** What was learned, from -1 to 1, before a correction. */
  value: z.number(),
  lean: Lean,
  walks: z.number().int(),
  loved: z.number().int(),
  /** What the owner said over it, if anything. */
  verdict: TasteVerdict.nullable(),
})
export type SignalView = z.infer<typeof SignalView>

/** What `GET /api/v1/taste` answers, and what each correction answers too. */
export const TastePage = z.object({
  /** How many cards there are. With none there is nothing learned. */
  cards: z.number().int(),
  signals: z.array(SignalView),
})
export type TastePage = z.infer<typeof TastePage>

/** The body of `PUT /api/v1/taste/corrections/:key`. */
export const TasteCorrection = z.object({ verdict: TasteVerdict })
export type TasteCorrection = z.infer<typeof TasteCorrection>
