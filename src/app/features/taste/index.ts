// Taste: the screen for what was learned from the cards, and the owner's corrections of it.
// Collected by ../index.ts.
import { defineFeature } from '../../feature.ts'
import { Taste } from './Taste.tsx'

export const feature = defineFeature({
  name: 'taste',
  routes: [{ path: '/taste', Component: Taste }],
  settingsSections: [],
  links: [],
})
