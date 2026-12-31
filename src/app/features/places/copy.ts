// Places: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
import type { Lack, LandKind, PlaceState, RetiredReason } from '../../../shared/contracts/core.ts'

const count = (n: number) => n.toLocaleString('en-US')

export const copy = {
  title: 'Places',

  // The list
  search: 'Search places by name',
  searchHint: 'Search by name',
  states: { checked: 'Checked', candidate: 'Candidate', unlocated: 'No location', retired: 'Retired' } satisfies Record<PlaceState, string>,
  show: 'Show',
  walked: 'Walked',
  kinds: 'Kinds',
  counts: (places: number, checked: number, walked: number) => `${count(places)} ${places === 1 ? 'place' : 'places'} · ${count(checked)} checked · ${count(walked)} walked`,
  more: 'Show more',
  known: 'Places you already knew',
  knownAbout: 'Tick the ones you have walked',
  noneTitle: 'No places yet',
  noneBody: 'Turn on a state in Settings, and its places come in with the next pull.',
  noneAction: 'Choose states',
  noMatchTitle: 'Nothing like that',
  noMatchBody: 'No place fits all of that.',
  clear: 'Clear the filters',

  // The kinds and sources to filter by
  kindsTitle: 'Which kinds?',
  kind: 'Kind of place',
  source: 'Where it came from',
  showThem: 'Show them',

  // One place
  log: 'Log a walk here',
  walkSize: (length: string) => `${length} of path`,
  standout: 'Rare standout',
  mapOf: (name: string) => `Map of ${name} and its parking`,
  wayIn: 'Way in',
  checked: (day: string) => `checked ${day}`,

  // Why it is not a pick
  lacksTitle: 'What it lacks',
  lacksLead: 'It is never a pick until these are known.',
  lacks: {
    location: { title: 'Where it is', about: 'Nobody has put it on the map.' },
    parking: { title: 'A parking spot that counts', about: 'One you can walk from to the place.' },
    access: { title: 'Whether you may be there', about: 'No source says yet.' },
    dogs: { title: 'Whether dogs are allowed', about: 'The rule has not been looked up.' },
    'walk-m': { title: 'How much walking it holds', about: 'No path has been measured.' },
  } satisfies Record<Lack, { title: string; about: string }>,
  viewOnly: 'Look from the road. You may not walk here, so it is never a pick.',
  noDogs: 'Dogs are not allowed, so it is never a pick.',
  retired: {
    'never-again': 'Retired: you said never again.',
    private: 'Retired: it is private, posted or fenced. It stays out for good.',
    gone: 'Retired: it is not there any more.',
    duplicate: 'Retired: it is the same place as another.',
  } satisfies Record<RetiredReason, string>,
  goTo: (name: string) => `Go to ${name}`,

  // Parking
  parking: 'Parking',
  noParking: 'No parking spot is known.',
  spotCounts: 'Counts',
  spotShown: 'The one a pick shows',
  spotUnsure: 'Does not count: nobody knows if you can walk from it',
  spotFlagged: 'Does not count: you said the parking was bad',
  spotGone: 'Does not count: it is gone',
  walkIn: (length: string) => `${length} walk in`,
  nextTo: 'Right at the place',
  wayInAt: (note: string | null) => (note ? `Way in: ${note}` : 'The way in is on the map'),
  point: 'Coordinates',

  // The facts
  facts: 'What is known',
  location: 'Location',
  walking: 'Walking',
  land: 'Kind of land',
  isolatedAnswers: { yes: 'Likely quiet', no: 'Often busy', unknown: 'Not known' },
  landKinds: {
    'state-park': 'State park',
    'state-forest': 'State forest',
    'state-wildlife-area': 'State wildlife area',
    'state-natural-area': 'State natural area',
    'state-trail': 'State trail',
    'national-forest': 'National forest',
    'army-corps': 'Army Corps land',
    'national-park': 'National park',
    'national-wildlife-refuge': 'National wildlife refuge',
    'county-park': 'County park',
    'city-park': 'City park',
    'regional-park': 'Regional park',
    'public-way': 'Public way',
    other: 'Other land',
  } satisfies Record<LandKind, string>,

  // Sources and walks
  sources: 'Sources',
  seen: (day: string) => `Last seen ${day}`,
  callsIt: (name: string) => `Calls it ${name}`,
  walks: 'Your walks',
  noDay: 'Before the app',
  ratings: { loved: 'Loved', fine: 'Fine', 'never-again': 'Never again' },

  // Finding a place by its name
  find: 'Find a place',
  findHint: 'Type part of its name',
  findNone: 'No place has that in its name.',
  findMore: 'There are more. Type a little more of the name.',

  // Dropping a pin
  tapMap: 'Tap the map where it is.',
  tapNearer: 'Nearer. Tap the spot again.',
  gotIt: 'Got it. Tap again to move the pin.',
} as const
