// The router: every feature's routes, inside the shell. FROZEN after wave 1.
import { type RouteObject, createBrowserRouter } from 'react-router'
import type { Feature } from './feature.ts'
import { FEATURES } from './features/index.ts'
import { TABS } from './nav.ts'
import { NoSuchPage, NotBuilt, RouteFault } from './shell/placeholders.tsx'
import { Shell } from './shell/Shell.tsx'

/** The page that shows every part in every state, in development only: a build leaves it out. */
const galleryRoutes: RouteObject[] = import.meta.env.DEV ? [{ path: '/gallery', handle: { withoutHome: true }, lazy: async () => ({ Component: (await import('./ui/gallery/Gallery.tsx')).Gallery }) }] : []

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
      // A screen loaded on demand shows the ground alone for the moment it takes.
      HydrateFallback: () => <div aria-hidden className="ground" />,
      children: [...featureRoutes, ...placeholders, ...galleryRoutes, { path: '*', element: <NoSuchPage /> }],
    },
  ]
}

export function createAppRouter() {
  return createBrowserRouter(buildRoutes(FEATURES))
}
