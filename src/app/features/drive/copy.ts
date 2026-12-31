// Drive times: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
export const copy = {
  title: 'Drive times',
  about: 'From Home to each parking spot, worked out once.',
  counts: 'Drives from Home',
  routed: 'By road',
  estimated: 'Estimates, marked “about”',
  todo: 'Still to do',
  workOut: 'Work them out',
  tryAgain: 'Try the estimates again',
  working: 'Working out drives',
  allDone: 'Every drive is worked out.',
  noKey: 'There is no key for the drive-time service yet, so every drive is an estimate.',
  down: 'The drive-time service is not answering. The rest are estimates for now.',
  failed: 'That stopped part way. What was done is kept.',
  // The licence asks for this line where the times are used (docs/notes/drive-time-service.md).
  credit: [
    { text: '© openrouteservice by HeiGIT', url: 'https://openrouteservice.org' },
    { text: 'Data from OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' },
  ],
} as const
