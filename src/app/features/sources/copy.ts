// Sources: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
export const copy = {
  title: 'Sources',
  lead: 'Every place here came from one of these, or from you.',
  link: 'Sources',
  linkAbout: 'Where the places come from, and the last pulls',
  credits: 'With thanks to',

  // The last pulls
  pulls: 'Last pulls',
  noPulls: 'Nothing has been pulled yet. Turn on a state in Settings, then run the pull on your computer.',
  pull: (source: string, state: string) => `${source}, ${state}`,
  status: {
    done: (day: string) => `Finished ${day}`,
    paused: (day: string) => `Paused since ${day}. It carries on with the next run.`,
    running: (day: string) => `Running since ${day}`,
  },
  rows: 'rows',

  // The states that are on
  states: 'States',
  statesAbout: 'A pull brings in places from each state that is on.',
  noStates: 'No state is on yet.',
  choose: 'Choose states',
  change: 'Change the states',
  chooseTitle: 'Which states?',
  find: 'Find a state',
  findNone: 'No state has that in its name.',
  done: 'Done',
} as const
