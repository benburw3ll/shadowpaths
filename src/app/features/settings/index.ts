// Settings: the screen that shows every feature's own section.
// Collected by ../index.ts.
import { defineFeature } from '../../feature.ts'
import { SettingsScreen } from './SettingsScreen.tsx'

export const feature = defineFeature({
  name: 'settings',
  routes: [{ path: '/settings', Component: SettingsScreen }],
  settingsSections: [],
  links: [],
})
