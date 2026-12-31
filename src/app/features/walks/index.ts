// The walk log: the screens for logging a walk, its card, and the list and map of walks.
// Collected by ../index.ts.
import { defineFeature } from '../../feature.ts'
import { NewWalk } from './NewWalk.tsx'
import { WalkCard } from './WalkCard.tsx'

export const feature = defineFeature({
  name: 'walks',
  routes: [
    { path: '/walks/new', Component: NewWalk, handle: { focus: true } },
    { path: '/walks/:id/card', Component: WalkCard, handle: { focus: true } },
  ],
  settingsSections: [],
  links: [],
})
