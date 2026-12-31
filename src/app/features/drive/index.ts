// Drive times: the screens for working out and storing the drive from a start point to each parking spot.
// Collected by ../index.ts. The ask screen uses the run in data.ts.
import { defineFeature } from '../../feature.ts'
import { DriveSection } from './DriveSection.tsx'
import { copy } from './copy.ts'

export const feature = defineFeature({
  name: 'drive',
  routes: [],
  settingsSections: [{ id: 'drive-times', title: copy.title, order: 30, Component: DriveSection }],
  links: [],
})
