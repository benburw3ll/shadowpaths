// Whether an outside service is called for real, or its fake answers.
import type { Env } from '../env.ts'

/**
 * A deployed Worker calls the service. Tests and `pnpm dev` use the fake, unless `.dev.vars` names
 * the service in `REAL_SERVICES` (docs/adr/0005, decision 8).
 */
export function callsForReal(env: Env, service: 'map' | 'address' | 'drive' | 'model'): boolean {
  if (!import.meta.env.DEV) return true
  return (env.REAL_SERVICES ?? '').split(',').some((name) => name.trim() === service)
}
