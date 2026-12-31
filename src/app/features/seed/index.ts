// The seed: the screen for the places the owner already knew: which were walked, and where each one
// is. They are loaded by a command (docs/seed-format.md). Collected by ../index.ts.
import { defineFeature } from '../../feature.ts'
import { copy } from './copy.ts'
import { SeedScreen } from './SeedScreen.tsx'

export const feature = defineFeature({
  name: 'seed',
  routes: [{ path: '/places/seed', Component: SeedScreen }],
  settingsSections: [],
  links: [{ to: '/places/seed', label: copy.link, about: copy.linkAbout, order: 20 }],
})
