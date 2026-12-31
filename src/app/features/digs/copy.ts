// The dig: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
import type { Lack } from '../../../shared/contracts/core.ts'
import type { DigDrop, DigFailure, DigRefusal } from '../../../shared/contracts/digs.ts'

const refusals: Record<DigRefusal, string> = {
  cap: "This month's dig money is used up. It starts again on the 1st.",
  busy: 'A dig is running now. One goes at a time.',
  reserve: 'A dig cost more than one dig may. Digs wait until that is looked at on your computer.',
  'no-provider-limit': 'Digs are not set up yet. That is done once, on your computer.',
  'no-price': 'Digs are not set up yet: what one costs is not known.',
  'no-batch': 'Digs are set to a slower way that is not built yet.',
  'no-key': 'Digs are not set up yet. That is done once, on your computer.',
  'no-states': 'No state is turned on around here, so there is nowhere to dig. Turn one on in Settings.',
}

const failures: Record<DigFailure, string> = {
  'model-error': 'The search did not answer.',
  timeout: 'It ran out of time.',
  'max-tokens': 'It ran out of room before it was finished.',
  refusal: 'The search turned this one down.',
  schema: 'What came back could not be read.',
  paused: 'It kept stopping halfway.',
  'bad-answer': 'What came back could not be read.',
  interrupted: 'It was cut off.',
}

const drops: Record<DigDrop, string> = {
  'bad-shape': 'Could not be read',
  'no-evidence': 'No page speaks of it',
  'no-location': 'Not on the map there',
  'out-of-range': 'Too far to drive',
  'not-checked': 'The map did not answer',
  private: 'Private land',
}

const lacks: Record<Lack, string> = {
  location: 'Not placed on the map',
  parking: 'No parking found',
  access: 'Access not known',
  dogs: 'Dog rule not known',
  'walk-m': 'Walk not measured',
}

export const copy = {
  // The button, and the sheet that asks once
  dig: 'Dig for something new',
  left: (dollars: string, digs: number | null) => `${dollars} left this month${digs === null ? '' : `, about ${digs} ${digs === 1 ? 'dig' : 'digs'}`}`,
  seeRunning: 'See how it is going',
  startTitle: 'Dig for something new?',
  sends: 'What it sends out',
  sendsAbout: 'A rough box on the map, the kinds of place and the walk length. Never Home, and never your places.',
  takes: 'How long it takes',
  takesAbout: 'A few minutes. You can leave, and it goes on without you.',
  costs: 'What it costs',
  costsAbout: (average: string | null, reserve: string, left: string) => (average === null ? `${reserve} is set aside, and most digs cost less. ${left} is left this month.` : `About ${average}, of the ${left} left this month.`),
  start: 'Start the dig',

  // The wait
  digging: 'Digging',
  diggingLead: 'This takes a few minutes. You can leave, and it goes on without you.',
  steps: { queued: 'Getting ready', running: 'Looking through the web', checking: 'Checking each find on the map' },
  stepNow: 'now',
  stepDone: 'done',

  // The result
  foundTitle: (n: number) => (n === 0 ? 'Nothing new this time' : `${n} new ${n === 1 ? 'place' : 'places'}`),
  foundLead: (day: string, dollars: string) => `Dug ${day}, for ${dollars}`,
  nothingLead: (day: string, dollars: string) => `Dug ${day}, for ${dollars}. Nothing it found held up.`,
  open: 'See the place',
  askAgain: 'Ask again',
  almost: 'Almost',
  almostAbout: 'Each lacks something, so it is never picked until you settle it.',
  leftOut: 'Left out',
  known: 'Already in your list',

  // When it failed
  failedTitle: 'The dig failed',
  counted: (dollars: string) => `${dollars} is counted against this month.`,
  nothingSpent: 'Nothing was spent.',
  backToAsk: 'Back to the ask',

  // The way back to it
  last: 'The last dig',
  lastAbout: 'What it found, and what it cost',
  none: 'No dig yet',
  noneAbout: 'When an ask comes back thin, the button under the picks goes looking for more.',

  // The section on Settings
  budget: 'Dig budget',
  budgetLeft: (cap: string) => `left this month, of ${cap}`,
  noCap: 'no cap that can be read',
  budgetSpent: (dollars: string) => `${dollars} is spent.`,
  budgetReserve: (dollars: string) => `${dollars} is set aside for a dig before it starts.`,
  modes: { direct: 'It answers in minutes.', batch: 'It answers within the hour, at half the price.' },
  budgetFixed: 'These change only by a command on your computer.',

  refusals,
  failures,
  drops,
  lacks,
} as const
