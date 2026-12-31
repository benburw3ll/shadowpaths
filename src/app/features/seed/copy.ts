// The seed: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts. No word says where the list came from.
export const copy = {
  title: 'Places you already knew',
  lead: 'Tick the ones you have walked, so they are never a pick.',
  link: 'Places you already knew',
  linkAbout: 'Tick the ones you have walked',

  // What shows
  show: 'Show',
  toSettle: 'To settle',
  all: 'All',
  noPlace: 'No place',
  settled: 'Settled: walked, or on the map',

  // A row
  walked: (name: string) => `Walked: ${name}`,
  rate: (name: string) => `Your rating of ${name}`,
  ratings: { loved: 'Loved', fine: 'Fine', 'never-again': 'Never again' },
  onMap: 'On the map',
  onMapAs: (name: string) => `On the map as ${name}`,
  notOnMap: 'Not on the map yet',
  out: 'Out for good',
  retired: 'Retired',
  inLog: (walks: number) => (walks === 1 ? '1 walk in your log' : `${walks} walks in your log`),
  matchFound: 'Match found: same place?',
  pinIt: 'Pin it',

  // Taking a tick away
  unticked: 'No longer marked as walked',

  // Never again
  neverTitle: (name: string) => `Never go back to ${name}?`,
  neverBody: 'It is retired and will not come up again. You can change your rating here later.',
  neverYes: 'Never again',

  // The match
  matchTitle: 'Is it this one?',
  matchTitleOf: (name: string) => `Is it this ${name}?`,
  matchOf: (name: string) => `You know it as ${name}.`,
  matchCount: (n: number) => `${n} places have that name. This is the first.`,
  matchMap: (name: string) => `Map of ${name}`,
  matchWhat: 'If so, your walk moves to it for good.',
  same: 'Same place',
  notSame: 'Not the same',
  matched: (name: string) => `Matched to ${name}`,
  notMatched: 'Kept apart. You can pin it instead.',
  noMatch: 'There is nothing left to match.',

  // The pin
  pinTitle: (name: string) => `Where is ${name}?`,
  pinMap: 'Map for dropping a pin',
  pinSave: 'It is here',
  pinned: (name: string) => `${name} is on the map`,

  // Walks with no place
  walksLead: 'You walked these, but no place is known for them.',
  walksEmpty: 'Every walk has its place',
  attach: 'Attach to a place',
  attachTitle: 'Which place was it?',
  attached: (name: string) => `Attached to ${name}`,
  attachNeverBody: 'You rated this walk never again, so the place is retired and will not come up again.',
  attachNeverYes: 'Attach and retire',

  // Nothing there
  emptyTitle: 'Nothing is loaded',
  emptyBody: 'A list of places you know is loaded once from your computer, with the seed-load command.',
  doneTitle: 'All settled',
  doneBody: 'Every place here is walked or on the map.',
  showAll: 'Show them all',
} as const
