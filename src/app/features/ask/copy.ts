// The ask: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
import type { ShownPlace, Unusual } from '../../../shared/contracts/ask.ts'

/** "ruins", "ruins and water", "ruins, water and urban". */
export const listed = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)
const small = (tags: readonly { label: string }[]) => listed(tags.map((tag) => tag.label.toLowerCase()))

export const copy = {
  // The form
  title: 'Where to?',
  from: 'From',
  drive: 'How far to drive',
  band: (min: number, from: number, to: number) => `About ${min} minutes: ${from} to ${to}`,
  walk: 'How long to walk',
  walkIs: (distance: string) => `About ${distance}`,
  unit: 'min',
  kinds: 'What kind of place',
  kindsHint: 'None means any',
  isolated: 'Isolated',
  isolatedAbout: 'Few or no people, and no narrow path',
  find: 'Find a walk',

  kept: 'Kept on this device',

  // Drives being worked out
  working: 'Working out drives',
  drivesDown: 'The drive-time service is not answering, so new drives are estimates for now.',

  // Presets
  presets: 'Presets',
  save: 'Save as preset',
  saveAbout: 'One tap fills all of this in.',
  presetName: 'What to call it',
  savePreset: 'Save it',
  saved: 'Preset saved',
  edit: 'Edit',
  editTitle: 'Your presets',
  done: 'Done',
  removed: (name: string) => `${name} removed`,
  /** A name for a preset, so none has to be typed. */
  presetIs: (drive: string, tags: readonly { label: string }[], isolated: boolean) => [drive, tags.length > 0 ? small(tags.slice(0, 2)) : isolated ? 'isolated' : 'anything'].join(', '),

  // Where from
  fromTitle: 'Where from?',
  elsewhere: 'Somewhere else',
  startHere: 'Start from here',

  // The picks
  picksTitle: 'Your picks',
  lastTitle: 'Your last picks',
  lastRow: 'Last picks',
  saidAsk: (drive: string, walk: string) => `About ${drive} out, ${walk} of walking`,
  savedAgo: (ago: string) => `Saved ${ago}`,
  change: 'Change the ask',
  askAgain: 'Ask again',
  goingTo: (drive: string) => `You chose this, ${drive} drive`,
  chosenTitle: 'You chose',
  alsoTitle: 'Also in reach',
  forget: 'Forget the chosen place',
  forgotten: 'No place is chosen now',
  chosenGone: (name: string) => `${name} can no longer be picked, so it is not your choice any more.`,
  tooFew: (n: number, from: number, to: number) => `Only ${n} ${n === 1 ? 'place fits' : 'places fit'} between ${from} and ${to} minutes. The drive was not stretched to find more.`,
  noPicksTitle: 'No picks yet',
  /** Every pick of a kept answer has since been walked or can no longer be shown. */
  usedUpTitle: 'These picks are used up',
  usedUp: 'Each one has been walked since, or can no longer be picked. Ask again for new ones.',
  noneTitle: 'Nothing new fits',
  none: (from: number, to: number) => `No place you have not walked fits this ask between ${from} and ${to} minutes. Try another drive, a shorter walk or fewer kinds.`,
  moreDrives: 'More drives are worked out, so more places may fit.',
  mapTitle: 'Where to park',
  mapLabel: 'Map of the parking spots',

  // A card
  walkedOn: (day: string) => `walked ${day}`,
  driveOf: 'drive',
  walkOf: 'of path',
  /** Wraps after the distance, never before the last word. */
  walkIn: (distance: string) => `${distance} walk in`,
  checked: (day: string) => `checked ${day}`,
  parkingAt: (kind: string) => `Parking, ${kind.toLowerCase()}`,
  dogs: (note: string) => `Dogs: ${note}`,
  wayIn: 'Way in',
  navigate: 'Navigate to parking',
  another: 'Open in another maps app',
  choose: 'Choose this one',
  isChosen: 'Chosen',
  choseIt: 'Chosen. It opens here with no signal too.',
  notKept: 'This device could not keep it for later.',
  walked: 'I walked this',

  // Why it is here
  unusual: ({ label, walks }: Unusual) =>
    walks === 0 ? `Outside your usual: you have never walked a place tagged ${label.toLowerCase()}.` : `Outside your usual: only ${walks} of your walks ${walks === 1 ? 'was' : 'were'} at a place tagged ${label.toLowerCase()}.`,
  askedFor: (tags: ShownPlace['tags']) => `New to you: ${small(tags)}, as you asked.`,
  askedQuiet: 'New to you, and likely quiet, as you asked.',
  askedDrive: (drive: string) => `New to you, and close to the ${drive} you asked for.`,
  askedWalk: 'New to you, with room for the walk you asked for.',
} as const
