// Start points: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
export const copy = {
  home: 'Home',

  // Set Home, and Move Home
  setTitle: 'Where is Home?',
  setLead: 'Every drive is measured from it. You set it once.',
  setHere: 'Set Home here',
  isSet: 'Home is set',
  moveTitle: 'Move Home',
  moveLead: 'Drives are worked out again from the new one.',
  moveHere: 'Move Home here',
  moved: 'Home moved',

  // The picker
  address: 'Address',
  addressHint: 'Pick it from the list as you type, or press Look up.',
  addressExample: 'Street and town',
  lookUp: 'Look up',
  or: 'or',
  dropInstead: 'Drop a pin instead',
  dropAbout: 'No address is sent anywhere',
  typeInstead: 'Type an address instead',
  whichOne: 'Which one?',
  notThese: 'None of these',
  noMatch: 'No address like that was found. Check the spelling, or drop a pin.',
  tooShort: 'Type a street and a town.',
  isThisIt: 'Is this it?',
  movePin: 'Move the pin on a map',
  movePinAbout: 'If the spot is a bit off',
  typeAnother: 'Type another address',
  tapToMove: 'Tap the map to move the pin.',
  tapMap: 'Tap the map where it is.',
  tapNearer: 'Nearer. Tap the spot again.',
  gotIt: 'Got it. Tap again to move the pin.',
  mapLabel: 'Map for choosing a point',
  droppedPin: 'Dropped pin',
  callIt: 'What to call it',

  // The list of what the map has, under a box that is typed in
  onTheMap: 'On the map',
  inYourPlaces: (where: string) => (where === '' ? 'In your places' : `In your places · ${where}`),
  noneOnMap: 'The map has nothing by that name. Try other words, or its address.',

  // The section on Settings
  pinned: 'A pin on the map',
  move: 'Move Home',
  notSet: 'Not set yet',
  about: 'Every drive starts here',
} as const
