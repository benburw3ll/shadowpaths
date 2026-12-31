// The dig: the screens for the AI research run the owner starts with a button, and what it cost.
// Collected by ../index.ts. The button itself is `DigButton`, which the ask screen shows.
import type { RouteObject } from 'react-router'
import { defineFeature } from '../../feature.ts'
import { BudgetSection } from './BudgetSection.tsx'
import { copy } from './copy.ts'
import { DigScreen } from './DigScreen.tsx'

/** The button on a page of its own, in development only: a build leaves it out. */
const trial: RouteObject[] = import.meta.env.DEV ? [{ path: '/gallery/dig', lazy: async () => ({ Component: (await import('./ButtonTrial.tsx')).ButtonTrial }) }] : []

export const feature = defineFeature({
  name: 'digs',
  // `/digs/latest` is the last dig, whenever that was.
  routes: [{ path: '/digs/:id', Component: DigScreen }, ...trial],
  settingsSections: [{ id: 'dig-budget', title: copy.budget, order: 40, Component: BudgetSection }],
  links: [{ to: '/digs/latest', label: copy.last, about: copy.lastAbout, order: 50 }],
})
