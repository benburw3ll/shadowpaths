// The frame every screen sits in: the ground, the screen, the five tabs, and the two things that
// can happen to any screen: the signal goes, or the sign-in ends.
import { WifiOff } from 'lucide-react'
import { type CSSProperties, useEffect, useState, useSyncExternalStore } from 'react'
import { Outlet, ScrollRestoration, useLocation, useMatches } from 'react-router'
import { type Feature, FeaturesContext, type RouteHandle } from '../feature.ts'
import { useHomeGate } from '../features/start/home-gate.ts'
import { SetHome } from '../features/start/SetHome.tsx'
import { onSignedOut } from '../lib/api.ts'
import { type Tab, tabFor } from '../nav.ts'
import { Button } from '../ui/Button.tsx'
import { uiCopy } from '../ui/copy.ts'
import { Sheet } from '../ui/Sheet.tsx'
import { ToastProvider } from '../ui/Toast.tsx'
import { TabBar } from './TabBar.tsx'

/** Where the light falls on the ground, tab by tab. It moves across as the owner does. */
const light: Record<Tab['id'], [string, string]> = {
  ask: ['50%', '10%'],
  log: ['14%', '26%'],
  places: ['86%', '20%'],
  taste: ['24%', '62%'],
  settings: ['88%', '72%'],
}

function watchSignal(changed: () => void): () => void {
  window.addEventListener('online', changed)
  window.addEventListener('offline', changed)
  return () => {
    window.removeEventListener('online', changed)
    window.removeEventListener('offline', changed)
  }
}

export function Shell({ features }: { features: Feature[] }) {
  const { pathname } = useLocation()
  const matches = useMatches()
  const online = useSyncExternalStore(watchSignal, () => navigator.onLine)
  const [signedOut, setSignedOut] = useState(false)

  useEffect(() => onSignedOut(() => setSignedOut(true)), [])

  const says = (what: keyof RouteHandle) => matches.some((match) => (match.handle as RouteHandle | undefined)?.[what] === true)
  const gate = useHomeGate(online)
  const home = says('withoutHome') ? 'open' : gate
  // One job with nothing around it, such as the card after a walk, hides the tabs.
  const focus = home !== 'open' || says('focus')
  const [x, y] = light[tabFor(pathname)?.id ?? 'ask']

  return (
    <FeaturesContext value={features}>
      <ToastProvider>
        <div aria-hidden className="ground" style={{ '--beam-x': x, '--beam-y': y } as CSSProperties} />
        {!online && (
          <div role="status" className="glass-sheet fixed top-[calc(0.5rem+env(safe-area-inset-top))] left-1/2 z-30 flex min-h-11 -translate-x-1/2 items-center gap-2.5 rounded-full px-5 text-body font-semibold">
            <WifiOff aria-hidden size={20} className="text-care" />
            {uiCopy.noSignalShort}
          </div>
        )}
        {/* The note above needs room, or it lies over the screen's title: a lot on a phone, and a
            little on a desktop, where the title's own place depends on the device's fonts. */}
        <main key={pathname} data-focus={focus || undefined} className={`min-h-dvh pb-[calc(var(--tabs-room)+1.5rem)] desk:pb-16 desk:pl-[var(--rail-room)] ${online ? '' : 'pt-11 desk:pt-3'}`}>
          {home === 'open' && <Outlet />}
          {home === 'missing' && <SetHome />}
        </main>
        {!focus && <TabBar />}
        <Sheet
          open={signedOut}
          onClose={() => setSignedOut(false)}
          title={uiCopy.signedOutTitle}
          actions={
            <Button kind="primary" size="large" wide onClick={() => window.location.reload()}>
              {uiCopy.signInAgain}
            </Button>
          }
        >
          <p className="m-0 text-lead text-soft">{uiCopy.signedOutBody}</p>
        </Sheet>
        <ScrollRestoration />
      </ToastProvider>
    </FeaturesContext>
  )
}
