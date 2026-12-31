// Whether the app has a Home yet. Without one nothing can be picked, so the shell shows Set Home.
import { useEffect, useState } from 'react'
import { useStartPoints } from './data.ts'

/** How long the first screen waits to hear about Home before it opens without knowing. */
const PATIENCE_MS = 1500

/**
 * `missing`: the app answered, and there is no Home. `waiting`: it has not answered yet, for a
 * moment at most. `open`: there is a Home, or nobody can say (no signal, a slow one, the sign-in
 * has ended), and then the last picks must still read.
 */
export function useHomeGate(online: boolean): 'open' | 'waiting' | 'missing' {
  const points = useStartPoints()
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [])
  if (points.data) return points.data.home === null && online ? 'missing' : 'open'
  // `isFetched` stays true once a first try has failed: a screen that asks again must not close it.
  return !points.isFetched && online && !waited ? 'waiting' : 'open'
}
