// The five tabs: a bar of glass under the thumb on a phone, a rail at the side on a desktop.
import { clsx } from 'clsx'
import { Compass, Footprints, Heart, type LucideIcon, MapPinned, Settings2 } from 'lucide-react'
import { NavLink, useLocation } from 'react-router'
import { TABS, type Tab, tabFor } from '../nav.ts'
import { shellCopy } from './copy.ts'

const icons: Record<Tab['id'], LucideIcon> = { ask: Compass, log: Footprints, places: MapPinned, taste: Heart, settings: Settings2 }

export function TabBar() {
  const { pathname } = useLocation()
  const here = TABS.findIndex((tab) => tab.id === tabFor(pathname)?.id)
  return (
    <nav
      aria-label={shellCopy.appName}
      className="glass-bar fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 rounded-card p-1.5 desk:inset-y-4 desk:right-auto desk:left-4 desk:w-64 desk:rounded-sheet desk:p-4"
    >
      <div className="mb-6 hidden items-center gap-3.5 px-2 pt-2 desk:flex">
        <img src="/icons/icon.svg" alt="" width="48" height="48" />
        <span className="wide text-lead font-semibold">{shellCopy.appName}</span>
      </div>
      <ul className="relative m-0 grid list-none grid-cols-5 p-0 desk:grid-cols-1 desk:gap-1.5">
        {here >= 0 && (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-1/5 transition-transform duration-400 ease-out desk:hidden"
            style={{ transform: `translateX(${here * 100}%)` }}
          >
            <span className="glass-lit block h-full rounded-control" />
          </span>
        )}
        {TABS.map((tab, i) => {
          const Icon = icons[tab.id]
          const chosen = i === here
          return (
            <li key={tab.id} className="relative min-w-0">
              <NavLink
                to={tab.path}
                end={tab.path === '/'}
                className={clsx(
                  'press flex min-h-16 flex-col items-center justify-center gap-1 rounded-control text-[0.8125rem] leading-none font-semibold no-underline desk:min-h-15 desk:flex-row desk:justify-start desk:gap-4 desk:px-5 desk:text-lead',
                  chosen ? 'text-[var(--lit-ink)] desk:glass-lit' : 'text-soft',
                )}
              >
                <Icon aria-hidden size={27} strokeWidth={chosen ? 2.2 : 1.8} className="shrink-0" />
                {tab.label}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
