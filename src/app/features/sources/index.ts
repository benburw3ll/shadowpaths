// Sources: the screens for where places come from: the sources page and the states that are on.
// Collected by ../index.ts. The map's corner links to the page.
import { defineFeature } from '../../feature.ts'
import { copy } from './copy.ts'
import { SourcesScreen } from './SourcesScreen.tsx'
import { StatesSection } from './StatesSection.tsx'

export const feature = defineFeature({
  name: 'sources',
  routes: [{ path: '/sources', Component: SourcesScreen }],
  settingsSections: [{ id: 'states', title: copy.states, order: 20, Component: StatesSection }],
  links: [{ to: '/sources', label: copy.link, about: copy.linkAbout, order: 30 }],
})
