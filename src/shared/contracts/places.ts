// Places: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
//
// A place's name is never in a web address: a search travels in a body.
import { z } from 'zod'
import { Access, Dogs, Id, PlaceState, RetiredReason, SourceKey, TagSlug } from './core.ts'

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
