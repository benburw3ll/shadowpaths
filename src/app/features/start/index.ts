// Start points: the screens for Home and the one-off start points drive times are measured from.
// Collected by ../index.ts. While there is no Home the shell shows `SetHome` on every route
// (home-gate.ts). The ask screen uses `StartPointPicker` and the hooks in data.ts.
import { defineFeature } from '../../feature.ts'
import { copy } from './copy.ts'
import { HomeSection } from './HomeSection.tsx'
import { MoveHome } from './MoveHome.tsx'

export const feature = defineFeature({
  name: 'start',
  routes: [{ path: '/settings/home', Component: MoveHome, handle: { focus: true } }],
  settingsSections: [{ id: 'home', title: copy.home, order: 10, Component: HomeSection }],
  links: [],
})
