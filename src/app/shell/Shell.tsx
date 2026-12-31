// The frame every screen sits in: the screen, and the five tabs.
import { NavLink, Outlet } from 'react-router'
import type { Feature } from '../feature.ts'
import { TABS } from '../nav.ts'
import { shellCopy } from './copy.ts'

export function Shell(_props: { features: Feature[] }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex-1 pb-24">
        <Outlet />
      </main>
      <nav aria-label={shellCopy.appName} className="fixed inset-x-0 bottom-0 flex justify-around border-t border-white/10 bg-slate-950/80 backdrop-blur">
        {TABS.map((tab) => (
          <NavLink key={tab.id} to={tab.path} end={tab.path === '/'} className={({ isActive }) => `min-h-14 flex-1 px-2 py-4 text-center text-sm ${isActive ? 'font-semibold text-sky-300' : 'opacity-70'}`}>
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
