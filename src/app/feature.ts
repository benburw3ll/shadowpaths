// What a feature hands the shell. FROZEN after wave 1.
//
// Each feature's `index.ts` exports one `feature`. The router collects every feature's `routes`,
// the Settings screen shows every feature's `settingsSections` and `links`, and no feature edits
// a shared file to appear.
import { type ComponentType, createContext } from 'react'
import type { RouteObject } from 'react-router'
import type { FeatureName } from '../shared/features.ts'

/** One block on the Settings screen, such as Home, States, Drive times or Dig budget. */
export interface SettingsSection {
  /** Unique, in kebab case. Also the anchor: `/settings#<id>`. */
  id: string
  title: string
  /** Lower shows first. Home 10, States 20, Drive times 30, Dig budget 40; leave gaps. */
  order: number
  /** What is under the title. The Settings screen puts it in a `Card`, so it brings no panel of its own. */
  Component: ComponentType
}

/** A way to a screen that is not one of the five tabs. Shown on the Settings screen. */
export interface FeatureLink {
  /** A path of this feature's own, such as `/sources`. */
  to: string
  label: string
  /** One line on what is there. */
  about?: string
  /** Lower shows first. Default 100. */
  order?: number
}

export interface Feature {
  name: FeatureName
  /**
   * The feature's screens, as react-router route objects with absolute paths (`/walks`,
   * `/walks/new`, `/places/:id`). They render inside the shell, under its tabs. Use
   * `Component` (this file has no JSX) or `lazy`.
   *
   * A tab's own screen is the route whose `path` is exactly the tab's path in `src/app/nav.ts`
   * (`/` for Ask). Until a feature answers its tab, the shell shows "Not built yet" there.
   *
   * A route with `handle: { focus: true }` is one job with nothing around it: the shell hides the
   * tabs while it shows (the card after a walk, say).
   */
  routes: RouteObject[]
  settingsSections: SettingsSection[]
  links: FeatureLink[]
}

/** What a route's `handle` may say to the shell. */
export interface RouteHandle {
  /** One job with nothing around it: no tabs. */
  focus?: boolean
  /** Shows even while there is no Home. Every other route shows Set Home until there is one. */
  withoutHome?: boolean
}

/** Every feature the shell was built with, for the Settings screen. */
export const FeaturesContext = createContext<readonly Feature[]>([])

export function defineFeature(feature: Feature): Feature {
  return feature
}
