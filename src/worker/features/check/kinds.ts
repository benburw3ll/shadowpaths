// What counts as an odd place on the open map, and the tag each kind maps to (docs/adr/0004,
// decision 3). These are the defaults a pull puts in the table `source_kinds`; from then on the
// rows are what is read, so a mapping can be changed without a release.
//
// A kind is the map's own word: `historic=ruins`, or `abandoned:railway=*` for any value.

export interface KindRow {
  kind: string
  tag_slug: string
}

const rows = (tag_slug: string, ...kinds: string[]): KindRow[] => kinds.map((kind) => ({ kind, tag_slug }))

export const OSM_KINDS: readonly KindRow[] = [
  ...rows('ruins', 'historic=ruins', 'building=ruins', 'ruins=yes', 'ruins:building=*', 'ruins:man_made=*', 'historic=archaeological_site', 'historic=fort', 'historic=castle', 'historic=lime_kiln'),
  ...rows('abandoned', 'abandoned=yes', 'disused=yes', 'abandoned:building=*', 'disused:building=*', 'abandoned:amenity=*', 'abandoned:highway=*', 'abandoned:leisure=*', 'abandoned:tourism=*', 'abandoned:aeroway=*', 'disused:aeroway=*'),
  ...rows('abandoned', 'abandoned:military=*', 'disused:military=*', 'abandoned:power=*', 'disused:power=*', 'abandoned:landuse=*'),
  ...rows('industrial', 'historic=industrial', 'historic=mine', 'historic=mine_shaft', 'historic=mine_adit', 'historic=mill', 'historic=factory', 'historic=quarry', 'man_made=chimney', 'man_made=kiln', 'man_made=mineshaft', 'man_made=adit', 'man_made=works'),
  ...rows('industrial', 'abandoned:man_made=*', 'disused:man_made=*', 'abandoned:industrial=*', 'disused:industrial=*', 'landuse=industrial', 'landuse=quarry', 'landuse=brownfield', 'disused:landuse=*'),
  ...rows('rail-bed', 'railway=abandoned', 'railway=disused', 'abandoned:railway=*', 'disused:railway=*', 'historic=railway', 'historic=railway_station'),
  ...rows('ghost-town', 'abandoned:place=*', 'disused:place=*', 'historic=ghost_town', 'historic=village'),
  ...rows('quirky', 'man_made=tower', 'historic=bridge', 'historic=aircraft', 'historic=locomotive', 'historic=ship', 'historic=wreck', 'historic=vehicle', 'historic=tank', 'historic=bunker', 'historic=folly'),
  ...rows('cemetery', 'historic=cemetery', 'abandoned:cemetery=*'),
  ...rows('water', 'historic=dam', 'historic=canal', 'historic=lock', 'abandoned:waterway=*', 'disused:waterway=*'),
]

type Tags = Readonly<Record<string, string>>

/** Marks that say a thing is out of use. */
const OUT_OF_USE = /^(abandoned|disused|ruins)(:|$)/
const outOfUse = (tags: Tags) => tags.historic !== undefined || Object.entries(tags).some(([key, value]) => OUT_OF_USE.test(key) && value !== 'no')

/** Kinds that count only when the thing is no longer in use: most works and quarries still are. */
const ONLY_OUT_OF_USE = new Set(['landuse=industrial', 'landuse=quarry', 'man_made=works'])

/** Towers that every town has and nobody walks to. */
const PLAIN_TOWERS = /^(communication|lighting|power|cooling|radar|monitoring|suspension|siren|bell_tower|minaret)$/

/** Nothing is left to see of these, whatever else they are tagged. */
const GONE = /^(razed|demolished|dismantled|removed|destroyed)(:|$)/

/** The rows whose kind a feature is, by its tags. None: it is not an odd place. */
export function kindsOf<K extends KindRow>(tags: Tags, kinds: readonly K[]): K[] {
  if (tags.railway === 'razed' || tags.railway === 'dismantled') return []
  if (Object.entries(tags).some(([key, value]) => GONE.test(key) && value === 'yes')) return []
  return kinds.filter(({ kind }) => {
    const [key, value] = splitKind(kind)
    const has = tags[key]
    if (has === undefined || has === 'no' || (value !== '*' && has !== value)) return false
    if (ONLY_OUT_OF_USE.has(kind)) return outOfUse(tags)
    if (kind === 'man_made=tower') return !PLAIN_TOWERS.test(tags['tower:type'] ?? '')
    // `disused=yes` says how a thing is, not what it is: a closed shop is not a place to walk to.
    if (kind === 'disused=yes' || kind === 'abandoned=yes') return tags.shop === undefined && tags.office === undefined
    return true
  })
}

export function splitKind(kind: string): [key: string, value: string] {
  const at = kind.lastIndexOf('=')
  return at < 0 ? [kind, '*'] : [kind.slice(0, at), kind.slice(at + 1)]
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')

/**
 * The rows a claimed kind means: the map's own word (`historic=ruins`), or the name of a tag as a
 * person writes it ("Ghost town").
 */
export function kindsClaimed(claim: string, kinds: readonly KindRow[]): KindRow[] {
  const claimed = words(claim)
  return claimed === '' ? [] : kinds.filter((row) => row.kind === claim || words(row.tag_slug) === claimed)
}
