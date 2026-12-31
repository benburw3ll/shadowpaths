// The ask's screens: the form, the picks and the chosen place, all on the Ask tab.
import { defineFeature } from '../../feature.ts'
import { AskScreen } from './AskScreen.tsx'

export const feature = defineFeature({
  name: 'ask',
  routes: [{ path: '/', Component: AskScreen }],
  settingsSections: [],
  links: [],
})
