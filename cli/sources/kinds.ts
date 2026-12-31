// The default rows of `source_kinds`: each source's own word for a kind of place, and the tag it maps
// to (docs/adr/0004, decision 3). A pull adds the rows that are missing and never changes one that
// is there, so the owner's own mapping stays.
import type { LandKind } from '../../src/shared/contracts/core.ts'
import { type NewRowOf, type Write, insertRow } from '../../src/worker/core/writes.ts'
import { OSM_KINDS } from '../../src/worker/features/check/kinds.ts'

type KindRow = NewRowOf<'source_kinds'>

/** Parks get park tags only, so they can't crowd out the odd places in an ask. */
const PARK_KINDS: Readonly<Partial<Record<LandKind, string>>> = {
  'state-park': 'state-park',
  'state-forest': 'nature',
  'state-wildlife-area': 'nature',
  'state-natural-area': 'nature',
  'state-trail': 'nature',
  'national-forest': 'nature',
  'national-park': 'other-park',
  'national-wildlife-refuge': 'nature',
  'army-corps': 'other-park',
  'county-park': 'other-park',
  'city-park': 'other-park',
  'regional-park': 'other-park',
}

/**
 * Wikidata's items by their kind, and every kind of that kind comes with it. A mine and a dam are left
 * out, and with the mine a quarry, which counts as one: an item seldom says whether it is still
 * worked, and many are. The open map has the old ones, and says that they are old.
 */
const ITEM_KINDS: Readonly<Record<string, string>> = {
  Q109607: 'ruins', // ruins
  Q839954: 'ruins', // archaeological site
  Q74047: 'ghost-town', // ghost town
  Q350895: 'ghost-town', // abandoned village
  Q357685: 'rail-bed', // abandoned railway
  Q4663385: 'rail-bed', // former railway station
  Q59772: 'industrial', // lime kiln
  Q852190: 'quirky', // shipwreck
}

/** The register has one kind: that a place is on it. */
export const LISTING = 'listing'

export const DEFAULT_KINDS: readonly KindRow[] = [
  ...OSM_KINDS.map((row) => ({ source: 'osm', ...row })),
  ...Object.entries(PARK_KINDS).map(([kind, tag_slug]) => ({ source: 'padus', kind, tag_slug })),
  ...Object.entries(ITEM_KINDS).map(([kind, tag_slug]) => ({ source: 'wikidata', kind, tag_slug })),
  { source: 'nrhp', kind: LISTING, tag_slug: 'quirky' },
]

/** The rows to add: the ones not there, whose tag the owner still has. */
export function missingKinds(there: readonly Pick<KindRow, 'source' | 'kind'>[], tags: ReadonlySet<string>): Write[] {
  const known = new Set(there.map(({ source, kind }) => `${source} ${kind}`))
  return DEFAULT_KINDS.filter((row) => !known.has(`${row.source} ${row.kind}`) && tags.has(row.tag_slug)).map((row) => insertRow('source_kinds', row, 'ignore'))
}

/** A line on what a place is, built from its kind, for a source that has none of its own. */
const LINES: Readonly<Record<string, string>> = {
  ruins: 'Ruins.',
  abandoned: 'An abandoned place.',
  industrial: 'Old works.',
  'rail-bed': 'An old rail line.',
  'ghost-town': 'A ghost town.',
  quirky: 'Something odd.',
  cemetery: 'An old cemetery.',
  water: 'Old waterworks.',
  'state-park': 'A state park.',
  'other-park': 'A park.',
  nature: 'Public land.',
}

export const lineFor = (tags: readonly string[]): string | null => tags.map((tag) => LINES[tag]).find((line) => line !== undefined) ?? null
/** Every line built here: a source with words of its own may write over one of these. */
export const isBuiltLine = (summary: string | null): summary is string => summary !== null && Object.values(LINES).includes(summary)
