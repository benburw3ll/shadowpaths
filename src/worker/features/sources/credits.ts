// The credit each source asks for (docs/adr/0004, decision 9). A state agency's own words go in
// AGENCIES when its adapter is written, after its licence has been read.
import { DATA_SOURCES, OWN_SOURCES } from '../../../shared/contracts/core.ts'
import { type SourceCredit, sourceName } from '../../../shared/contracts/sources.ts'

const NATIONAL: readonly SourceCredit[] = [
  { key: 'osm', words: '© OpenStreetMap contributors', about: 'Odd places, paths, parking and the map, under the Open Database License', url: 'https://www.openstreetmap.org/copyright' },
  { key: 'geofabrik', words: 'Geofabrik', about: "The extract of OpenStreetMap that each state's places are read from", url: 'https://download.geofabrik.de/' },
  { key: 'padus', words: 'Protected Areas Database of the United States, U.S. Geological Survey', about: 'Which land is public, and who looks after it', url: 'https://www.usgs.gov/data/protected-areas-database-united-states-pad-us-4' },
  { key: 'wikidata', words: 'Wikidata', about: 'Notable places, and what each one is', url: 'https://www.wikidata.org/wiki/Wikidata:Licensing' },
  { key: 'nrhp', words: 'National Register of Historic Places, National Park Service', about: 'Mills, mines, bridges and other old works', url: 'https://www.nps.gov/subjects/nationalregister/data-downloads.htm' },
]

const AGENCIES: Record<string, Omit<SourceCredit, 'key'>> = {}

const isAgency = (source: string) => !([...DATA_SOURCES, ...OWN_SOURCES] as string[]).includes(source)

/** Every credit the app shows: the national sources, then each state agency whose data is on. */
export function creditsFor(pulled: readonly string[]): SourceCredit[] {
  const agencies = [...new Set(pulled)].filter(isAgency).sort()
  return [...NATIONAL, ...agencies.map((key) => ({ key, ...(AGENCIES[key] ?? { words: sourceName(key), about: "A state's own parks, forests and wildlife areas", url: null }) }))]
}
