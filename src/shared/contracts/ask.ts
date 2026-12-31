// The ask: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts, and so is `Ask`
// itself, version 1 (docs/adr/0007).
import { z } from 'zod'
import { Access, Ask, AskPickRole, Day, Dogs, DriveMethod, Id, IsolatedGuess, Moment, ParkingSpotView, SourceKey, Tag, TagSlug, TasteReason } from './core.ts'

const Count = z.number().int().min(0)

/** Why a wildcard is one: its tag the owner has walked least, and how often. */
export const Unusual = z.object({ tag: TagSlug, label: z.string(), walks: Count })
export type Unusual = z.infer<typeof Unusual>

/** One place shown for an ask, with all a screen needs to read it later with no signal. */
export const ShownPlace = z.object({
  place_id: Id,
  role: AskPickRole,
  name: z.string(),
  /** What is there. */
  summary: z.string().nullable(),
  tags: z.array(z.object({ slug: TagSlug, label: z.string() })),
  access: Access,
  access_source: SourceKey.nullable(),
  access_checked_at: Moment.nullable(),
  /** `unknown` is shown as not known, never as fine. */
  dogs: Dogs,
  dogs_note: z.string().nullable(),
  dogs_source: SourceKey.nullable(),
  dogs_checked_at: Moment.nullable(),
  isolated: IsolatedGuess,
  walk_m: z.number().int().nullable(),
  drive_min: z.number().int().min(0),
  /** An `estimate` is shown with "about". */
  drive_method: DriveMethod,
  /** Where the car goes. Its way in is sent when it is known, and never required. */
  spot: ParkingSpotView,
  reasons: z.array(TasteReason),
  /** Set for a wildcard only. */
  unusual: Unusual.nullable(),
  /** The last day the owner walked it, for a place already been. A walk from the seed may have none. */
  last_walked_on: Day.nullable(),
})
export type ShownPlace = z.infer<typeof ShownPlace>

/** The body of `POST /api/v1/ask`. The device makes the id, so an ask that is sent twice is one ask. */
export const AskRequest = z.object({ id: Id, ask: Ask })
export type AskRequest = z.infer<typeof AskRequest>

/** The answer to an ask. */
export const AskAnswer = z.object({
  id: Id,
  ask: Ask,
  created_at: Moment,
  /** The drives that count for this ask, in minutes. It is never widened. */
  band: z.object({ from: Count, to: Count }),
  /** Places the owner has not walked, best first. */
  picks: z.array(ShownPlace),
  /** One more, on purpose outside the usual. */
  wildcards: z.array(ShownPlace),
  /** Walked places that fit. Never picks. */
  already_been: z.array(ShownPlace),
  /** Standouts to look at from the road. Never picks. */
  extras: z.array(ShownPlace),
  notes: z.object({
    /** Fewer places fit than an ask answers with. */
    too_few: z.boolean(),
    /** A drive shown here is an estimate. */
    estimates: z.boolean(),
    /** Parking spots in reach with no drive yet: more places may fit once they have one. */
    drives_todo: Count,
  }),
})
export type AskAnswer = z.infer<typeof AskAnswer>

/**
 * `GET /api/v1/ask/:id`: an ask as it was made and what it showed, by id. `role_now` is what each
 * place may be shown as today, and null when it may not be shown at all.
 */
export const StoredAsk = z.object({
  id: Id,
  ask: Ask,
  created_at: Moment,
  shown: z.array(z.object({ place_id: Id, parking_spot_id: Id.nullable(), role: AskPickRole, role_now: AskPickRole.nullable(), rank: Count, drive_min: Count.nullable(), chosen_at: Moment.nullable() })),
})
export type StoredAsk = z.infer<typeof StoredAsk>

/** The body of `PUT /api/v1/ask/:id/chosen`: the one place of the ask the owner is going to. */
export const ChoosePlace = z.object({ place_id: Id })
export type ChoosePlace = z.infer<typeof ChoosePlace>

/** A saved ask. The body of `PUT /api/v1/ask/presets` too: the same id again changes it. */
export const AskPreset = z.object({
  id: Id,
  name: z.string().trim().min(1).max(40),
  ask: Ask,
  /** Its place in the order, lowest first. */
  sort: z.number().int().min(0).max(1000),
})
export type AskPreset = z.infer<typeof AskPreset>

export const PresetsAnswer = z.object({ presets: z.array(AskPreset) })
export type PresetsAnswer = z.infer<typeof PresetsAnswer>

/** `GET /api/v1/ask/form`: what the form is made of, in one call. */
export const AskFormAnswer = z.object({
  /** The tags in use, in their order. */
  tags: z.array(Tag),
  limits: z.object({ max_drive_min: Count, flex_accept_min: Count, walk_pace_m_per_min: z.number().positive() }),
  /** The ask made last, to open with. */
  last: Ask.nullable(),
  presets: z.array(AskPreset),
})
export type AskFormAnswer = z.infer<typeof AskFormAnswer>

/** The drives an ask accepts (docs/adr/0005, decision 4). The form shows it and the query uses it. */
export function driveBand(driveMin: number, flexAcceptMin: number): { from: number; to: number } {
  return { from: Math.max(0, driveMin - flexAcceptMin), to: driveMin + flexAcceptMin }
}
