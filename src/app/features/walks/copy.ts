// The walk log: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
import type { CardParking, CardPeople, Rating } from '../../../shared/contracts/core.ts'

export const copy = {
  // Where was it?
  whereTitle: 'Where did you walk?',
  searchPlaces: 'Name of the place',
  searchHint: 'Start typing. If it is new, you can add it here.',
  matches: 'Places by that name',
  chosenPick: 'The one you chose',
  somewhereNew: (name: string) => `Somewhere new: ${name}`,
  somewhereNewAbout: 'Adds it to your places',
  beenBefore: (walks: number) => (walks === 1 ? 'Walked once before' : `Walked ${walks} times before`),
  neverWalked: 'Not walked yet',

  // How was it?
  howTitle: 'How was it?',
  notHere: 'Change',
  newPlace: 'New to your places',
  walkIn: (far: string) => `${far} walk in`,
  noSpot: 'No parking known here yet',
  addPin: 'Drop a pin where it is',
  pinMap: 'Map for pinning the new place',
  tapMap: 'Tap the map where it is.',
  tapNearer: 'Nearer. Tap the spot again.',
  pinned: 'Pinned. Tap again to move it.',
  day: 'Day',
  ratingAbout: { loved: 'More like this one', fine: 'Worth the walk', 'never-again': 'Take it out for good' } satisfies Record<Rating, string>,
  ratings: { loved: 'Loved it', fine: 'It was fine', 'never-again': 'Never again' } satisfies Record<Rating, string>,

  // Saving
  saved: 'Saved',
  saving: 'Saving',
  notSaved: 'Not saved',
  notSavedAfter: 'The last change to that card was not saved. Open the walk and tap it again.',
  walkSaved: 'Walk saved',
  takenBack: 'Taken back. Nothing was logged.',
  notTakenBack: 'That could not be taken back. Open the walk to delete it.',
  noSignalKeep: 'No signal. Your answers are still here, and they save when it is back.',

  // The card
  cardLead: 'Each tap is saved. The rest is up to you.',
  rating: 'How was it?',
  ratingShort: { loved: 'Loved', fine: 'Fine', 'never-again': 'Never again' } satisfies Record<Rating, string>,
  whichSpot: 'Where did you park?',
  spotAway: (kind: string, far: string) => `${kind}, ${far} away`,
  parking: 'How was the parking?',
  parkingAnswers: { 'as-described': 'As described', bad: 'Bad' } satisfies Record<CardParking, string>,
  people: 'Who else was there?',
  peopleAnswers: { empty: 'Nobody', 'a-few': 'A few', crowded: 'Crowded' } satisfies Record<CardPeople, string>,
  access: 'Any trouble getting in?',
  accessHint: 'Posted, fenced off, or told to leave',
  comeBack: 'Would you come back?',
  yes: 'Yes',
  no: 'No',
  note: 'Note',
  notePlaceholder: 'Anything worth remembering',
  noteHint: 'Only you ever read it.',
  done: 'Done',
} as const
