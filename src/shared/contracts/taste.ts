// Taste: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
import { z } from 'zod'
import { TasteReason } from './core.ts'

/** A reason that names a real walk: the place of the latest loved one behind it. */
export const NamedTasteReason = TasteReason.extend({ example: z.string().optional() })
export type NamedTasteReason = z.infer<typeof NamedTasteReason>
