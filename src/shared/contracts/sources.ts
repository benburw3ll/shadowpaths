// Sources: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
import { z } from 'zod'
import { Moment, SourceKey, SourcePullStatus, StateKey } from './core.ts'

/** What each source is called wherever a fact says where it came from. */
const NAMES: Record<string, string> = {
  osm: 'OpenStreetMap',
  padus: 'Protected Areas Database',
  wikidata: 'Wikidata',
  nrhp: 'National Register',
  gnis: 'Geographic Names',
  seed: 'Your list',
  owner: 'You',
  dig: 'A dig',
  card: 'Your card',
}

/** A state agency's key says its state and its name: `zz-parks` is "ZZ parks". */
export function sourceName(source: string): string {
  const known = NAMES[source]
  if (known !== undefined) return known
  const [state = '', ...agency] = source.split('-')
  return agency.length > 0 ? `${state.toUpperCase()} ${agency.join(' ')}` : source
}

/** The credit a source asks for, in its own words. */
export const SourceCredit = z.object({
  key: z.string(),
  words: z.string(),
  /** What the app uses it for. */
  about: z.string(),
  /** Its licence, or its own page. */
  url: z.string().nullable(),
})
export type SourceCredit = z.infer<typeof SourceCredit>

/** The last pull of one source for one state. */
export const SourcePullView = z.object({
  source: SourceKey,
  state_key: StateKey,
  status: SourcePullStatus,
  rows_written: z.number().int(),
  started_at: Moment,
  finished_at: Moment.nullable(),
})
export type SourcePullView = z.infer<typeof SourcePullView>

/** `GET /api/v1/sources`. */
export const SourcesAnswer = z.object({ credits: z.array(SourceCredit), pulls: z.array(SourcePullView) })
export type SourcesAnswer = z.infer<typeof SourcesAnswer>
