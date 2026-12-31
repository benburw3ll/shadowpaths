// The five tabs. FROZEN: no feature adds a tab. A feature's screen answers the tab's path, and
// anything else is reached by a `links` entry of its own feature.

export interface Tab {
  id: 'ask' | 'log' | 'places' | 'taste' | 'settings'
  /** The path the tab opens, and the path its own screen answers. */
  path: string
  label: string
}

export const TABS = [
  { id: 'ask', path: '/', label: 'Ask' },
  { id: 'log', path: '/walks', label: 'Log' },
  { id: 'places', path: '/places', label: 'Places' },
  { id: 'taste', path: '/taste', label: 'Taste' },
  { id: 'settings', path: '/settings', label: 'Settings' },
] as const satisfies readonly Tab[]

/** The tab a path sits under: the longest tab path that starts it. Ask's `/` matches only itself. */
export function tabFor(pathname: string): Tab | undefined {
  let best: Tab | undefined
  for (const tab of TABS) {
    const under = tab.path === '/' ? pathname === '/' : pathname === tab.path || pathname.startsWith(`${tab.path}/`)
    if (under && (!best || tab.path.length > best.path.length)) best = tab
  }
  return best
}
