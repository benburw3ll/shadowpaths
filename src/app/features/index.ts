// Every feature of the app, collected once. FROZEN after wave 1.
//
// All eleven features are listed here already. To add a screen, a Settings section or a link, fill
// in your own feature's `index.ts`: nothing in this file changes.
import type { FeatureName } from '../../shared/features.ts'
import type { Feature } from '../feature.ts'
import { feature as ask } from './ask/index.ts'
import { feature as check } from './check/index.ts'
import { feature as digs } from './digs/index.ts'
import { feature as drive } from './drive/index.ts'
import { feature as places } from './places/index.ts'
import { feature as seed } from './seed/index.ts'
import { feature as settings } from './settings/index.ts'
import { feature as sources } from './sources/index.ts'
import { feature as start } from './start/index.ts'
import { feature as taste } from './taste/index.ts'
import { feature as walks } from './walks/index.ts'

const byName = {
  start,
  settings,
  walks,
  seed,
  places,
  check,
  sources,
  drive,
  ask,
  digs,
  taste,
} satisfies Record<FeatureName, Feature>

export const FEATURES: Feature[] = Object.values(byName)
