// Whether dogs are allowed at a place (docs/adr/0004, decision 6, with the corrections of
// docs/adr/0009). The rule comes from the kind of land, and that rule differs from one state to the
// next, so a row is keyed by both. A place's own rule on the map beats its land's.
import type { AssessedFact, Dogs, LandKind } from '../../../shared/contracts/core.ts'
import type { LandUnit } from '../../seams/land-data/types.ts'
import { type Around, type Tags, gapTo, mapPage } from './around.ts'
import type { Goal } from './foot.ts'

export interface DogRule {
  /** The state it holds in, or null for federal land anywhere. */
  state: string | null
  land_kind: LandKind
  dogs: Dogs
  note: string | null
  /** The page the rule was read on. */
  url: string
}

/** Read on their pages on 2026-12-31. A kind with no row, or a state with none, is not known. */
export const DOG_RULES: readonly DogRule[] = [
  { state: null, land_kind: 'national-forest', dogs: 'allowed', note: 'on a lead of 6 feet or less at developed sites', url: 'https://www.ecfr.gov/current/title-36/section-261.16' },
  { state: null, land_kind: 'army-corps', dogs: 'allowed', note: 'on a lead under 6 feet in developed areas; not on swimming beaches or playgrounds', url: 'https://www.ecfr.gov/current/title-36/section-327.11' },
  { state: null, land_kind: 'national-park', dogs: 'unknown', note: 'the rule differs park by park', url: 'https://www.nps.gov/subjects/pets/index.htm' },
  { state: null, land_kind: 'national-wildlife-refuge', dogs: 'unknown', note: 'the rule differs refuge by refuge, and some ban dogs', url: 'https://www.fws.gov/law/pets-and-other-animals' },

  { state: 'mn', land_kind: 'state-park', dogs: 'allowed', note: 'on a lead of 6 feet or less; not in buildings or on beaches; a vehicle permit is needed', url: 'https://www.revisor.mn.gov/rules/6100.1100/' },
  { state: 'mn', land_kind: 'state-forest', dogs: 'allowed', note: 'on a lead of 6 feet or less in campgrounds and day-use areas', url: 'https://www.revisor.mn.gov/rules/6100.1100/' },
  { state: 'mn', land_kind: 'state-wildlife-area', dogs: 'allowed', note: 'on a lead from 16 April to 14 July', url: 'https://www.dnr.state.mn.us/wmas/wma-rules.html' },
  { state: 'mn', land_kind: 'state-natural-area', dogs: 'banned', note: 'not allowed at most natural areas', url: 'https://www.dnr.state.mn.us/snas/rules.html' },
  { state: 'mn', land_kind: 'state-trail', dogs: 'allowed', note: 'on a lead of 6 feet or less', url: 'https://www.dnr.state.mn.us/state-trails/rules.html' },

  { state: 'wi', land_kind: 'state-park', dogs: 'allowed', note: 'on a lead of 8 feet or less; not in buildings, on beaches, in picnic areas or playgrounds; a vehicle pass is needed', url: 'https://dnr.wisconsin.gov/topic/parks/rules/pets' },
  { state: 'wi', land_kind: 'state-trail', dogs: 'allowed', note: 'on a lead of 8 feet or less', url: 'https://dnr.wisconsin.gov/topic/parks/rules/pets' },
  { state: 'wi', land_kind: 'state-wildlife-area', dogs: 'allowed', note: 'on a lead of 8 feet or less from 15 April to 31 July', url: 'https://docs.legis.wisconsin.gov/code/admin_code/nr/001/17/04' },
  { state: 'wi', land_kind: 'state-natural-area', dogs: 'allowed', note: 'at most state-owned ones; not on land a conservancy owns', url: 'https://dnr.wisconsin.gov/topic/Lands/NaturalAreas/pets.html' },
]

export interface DogsFound {
  dogs: AssessedFact & { value: Dogs }
  note: string | null
}

/** A `dog` tag in our words, or null for one that says nothing we can use. */
function fromTag(tag: string | undefined): { value: Dogs; note: string | null } | null {
  if (tag === 'no') return { value: 'banned', note: null }
  if (tag === 'yes' || tag === 'unleashed' || tag === 'designated') return { value: 'allowed', note: null }
  return tag === 'leashed' ? { value: 'allowed', note: 'on a lead' } : null
}

/** Between two of the same rank a ban wins, then "it differs", then a yes (decision 5). */
const CAREFUL: readonly Dogs[] = ['banned', 'unknown', 'allowed']

export function dogsAt(around: Around, goal: Goal, own: Tags | null, units: readonly LandUnit[], state: string | null, rules: readonly DogRule[]): DogsFound {
  const mine = fromTag(own?.dog)
  if (mine !== null) return { dogs: { value: mine.value, source: 'osm', evidence_url: mapPage(goal.own_ref), evidence_note: 'The map has a rule for this place.' }, note: mine.note }

  const found: DogsFound[] = []
  // A park round the place that has a rule of its own on the map ranks with the land's rule.
  for (const park of around.parks) {
    const rule = fromTag(park.tags.dog)
    if (rule !== null && gapTo(park, goal.at) === 0) found.push({ dogs: { value: rule.value, source: 'osm', evidence_url: mapPage(park.ref), evidence_note: 'The map has a rule for the park around it.' }, note: rule.note })
  }
  for (const unit of units) {
    const rule = rules.find((row) => row.land_kind === unit.land_kind && (row.state === null || row.state === state))
    if (rule) found.push({ dogs: { value: rule.dogs, source: unit.source, evidence_url: rule.url, evidence_note: 'The rule for this kind of land.' }, note: rule.note })
  }
  found.sort((a, b) => CAREFUL.indexOf(a.dogs.value) - CAREFUL.indexOf(b.dogs.value))
  return found[0] ?? { dogs: { value: 'unknown', source: units[0]?.source ?? 'osm', evidence_url: null, evidence_note: 'Looked up, and no rule was found.' }, note: null }
}
