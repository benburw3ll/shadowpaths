// Places: the screens for the place list, a place's page, and the owner's own places and
// corrections. Collected by ../index.ts.
import { defineFeature } from '../../feature.ts'
import { AddPlaceScreen } from './AddPlaceScreen.tsx'
import { PlaceScreen } from './PlaceScreen.tsx'
import { PlacesScreen } from './PlacesScreen.tsx'

export const feature = defineFeature({
  name: 'places',
  routes: [
    { path: '/places', Component: PlacesScreen },
    { path: '/places/new', Component: AddPlaceScreen, handle: { focus: true } },
    { path: '/places/:id', Component: PlaceScreen },
  ],
  settingsSections: [],
  links: [],
})
