// The router: every feature's routes, inside the shell. FROZEN after wave 1.
import { type RouteObject, createBrowserRouter } from 'react-router'
import type { Feature } from './feature.ts'
import { FEATURES } from './features/index.ts'
import { TABS } from './nav.ts'
import { NoSuchPage, NotBuilt, RouteFault } from './shell/placeholders.tsx'
import { Shell } from './shell/Shell.tsx'

/** Whether some route answers this exact path (`/` is also answered by an index route). */
function answers(routes: RouteObject[], path: string): boolean {
  return routes.some((route) => route.path === path || (path === '/' && route.index === true))
}

/**
 * The route tree for a list of features. A tab no feature answers yet shows "Not built yet", so
 * the shell is whole from the first day and a feature appears by filling in its own `index.ts`.
 */
export function buildRoutes(features: Feature[]): RouteObject[] {
  const featureRoutes = features.flatMap((feature) => feature.routes)
  const placeholders: RouteObject[] = TABS.filter((tab) => !answers(featureRoutes, tab.path)).map((tab) => ({
    path: tab.path,
    element: <NotBuilt what={tab.label} />,
  }))
  return [
    {
      element: <Shell features={features} />,
      errorElement: <RouteFault />,
      children: [...featureRoutes, ...placeholders, { path: '*', element: <NoSuchPage /> }],
    },
  ]
}

export function createAppRouter() {
  return createBrowserRouter(buildRoutes(FEATURES))
}
