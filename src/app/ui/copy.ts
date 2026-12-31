// The words more than one feature shows. FROZEN after wave 1. There is one language.
//
// A place's facts are said the same way everywhere, and what is not known is said to be not known:
// a blank would read as safe.
export const uiCopy = {
  appName: 'Shadowpaths',

  // Facts
  parking: 'Parking',
  parkingKinds: { lot: 'Lot', street: 'Street', 'pull-off': 'Pull-off' },
  access: 'Access',
  accessValues: { walkable: 'Walkable', 'view-only': 'Look from the road', unknown: 'Not known', private: 'Private' },
  dogs: 'Dogs',
  dogsValues: { allowed: 'Allowed', banned: 'Not allowed', unknown: 'Not known' },
  isolated: 'Isolated',
  isolatedValues: { yes: 'Likely quiet', no: 'Often busy', unknown: 'Quiet not known' },
  notKnown: 'Not known',
  about: 'about',
  minutes: 'min',
  drive: 'drive',
  alreadyBeen: "You've already been",
  wildcard: 'Wildcard',
  checkedOn: (source: string, day: string) => `${source}, checked ${day}`,

  // States
  loading: 'Loading',
  tryAgain: 'Try again',
  errorTitle: 'That did not work',
  signedOutTitle: 'Your sign-in has ended',
  signedOutBody: 'Sign in again to carry on. What is on this screen stays until you do.',
  signInAgain: 'Sign in again',
  noSignalTitle: 'No signal',
  noSignalBody: 'This needs a connection. Your last picks still open on the Ask tab.',
  noSignalShort: 'No signal',
  limitTitle: "Today's free limit is used up",
  limitBody: (time: string) => `It starts again at ${time}. Nothing is lost, and there is nothing to do until then.`,
  notBuiltTitle: 'Not built yet',
  notBuiltBody: (what: string) => `${what} is on its way.`,

  // Controls
  close: 'Close',
  cancel: 'Cancel',
  back: 'Back',
  undo: 'Undo',
  dismiss: 'Dismiss',
  clear: 'Clear',
  remove: (what: string) => `Remove ${what}`,
  less: (what: string) => `Less ${what}`,
  more: (what: string) => `More ${what}`,
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Press and hold to copy',
  dayBefore: 'The day before',
  dayAfter: 'The day after',
  today: 'Today',
  yesterday: 'Yesterday',

  // The map
  zoomIn: 'Nearer',
  zoomOut: 'Further out',
  sources: 'Sources',
  mapNoSignal: 'The map can not be reached. The pins are still where they belong.',
  mapCannotDraw: 'This device can not draw the map.',
} as const
