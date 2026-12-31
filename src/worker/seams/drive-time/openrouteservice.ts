// openrouteservice, run by HeiGIT (docs/adr/0005, decision 1). What its pages say about quotas,
// storing results and signing up is in docs/notes/drive-time-service.md.
//
// The origin of a drive is a start point, so it is rounded here, on the way out: no caller can send
// Home's own coordinates. Nothing else about it is sent.
import { z } from 'zod'
import type { LatLon } from '../../../shared/contracts/core.ts'
import { roundPoint } from '../../core/geo.ts'
import type { Db } from '../../core/writes.ts'
import { loadSettings } from '../../lib/settings.ts'
import type { Drive, DriveTimeSeam } from './types.ts'

const PATIENCE_MS = 10_000
/** The most metres off a mapped way that either end of a way on foot may be (docs/adr/0004, decision 6). */
const OFF_THE_WAY_M = 150
/** The service's own codes for "no route between these" and "no way near this point". */
const NO_WAY = [2009, 2010]

/** Seconds and metres for one origin, in the order asked. Null where no road goes. */
const MatrixAnswer = z.object({
  durations: z.array(z.array(z.number().nullable())).length(1),
  distances: z.array(z.array(z.number().nullable())).length(1),
})
/** The service leaves the distance out when it is 0. */
const RouteAnswer = z.object({ routes: z.array(z.object({ summary: z.object({ distance: z.number().default(0) }) })).min(1) })
const Refusal = z.object({ error: z.object({ code: z.number() }) })

/** The service takes the longitude first. */
const place = ({ lat, lon }: LatLon) => [lon, lat]

export function openRouteService({ key, db, call = (input, init) => fetch(input, init) }: { key: string; db: Db; call?: typeof fetch }): DriveTimeSeam {
  /** One request and no second try. What went wrong can quote the request, so the error says nothing of it. */
  async function post(base: string, path: string, body: object): Promise<{ ok: boolean; body: unknown }> {
    try {
      const response = await call(`${base}${path}`, {
        method: 'POST',
        headers: { authorization: key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(PATIENCE_MS),
      })
      return { ok: response.ok, body: await response.json() }
    } catch {
      return { ok: false, body: undefined }
    }
  }
  const failed = () => new Error('the drive-time service did not answer')

  return {
    async matrix(origin, destinations) {
      if (destinations.length === 0) return []
      const settings = await loadSettings(db)
      const from = roundPoint(origin, settings['drive.origin_round_decimals'])
      const answer = await post(settings['drive.service_url'], '/matrix/driving-car', {
        locations: [from, ...destinations].map(place),
        sources: ['0'],
        destinations: destinations.map((_, i) => String(i + 1)),
        metrics: ['duration', 'distance'],
      })
      const parsed = MatrixAnswer.safeParse(answer.body)
      if (!answer.ok || !parsed.success) throw failed()
      const [seconds, metres] = [parsed.data.durations[0]!, parsed.data.distances[0]!]
      if (seconds.length !== destinations.length || metres.length !== destinations.length) throw failed()
      return seconds.map((time, i): Drive | null => {
        const length = metres[i] ?? null
        return time === null ? null : { drive_min: Math.ceil(time / 60), drive_m: length === null ? null : Math.round(length), method: 'routed' }
      })
    },

    async footRoute(from, to) {
      const { 'drive.service_url': base } = await loadSettings(db)
      const answer = await post(base, '/directions/foot-walking', {
        coordinates: [from, to].map(place),
        radiuses: [OFF_THE_WAY_M, OFF_THE_WAY_M],
        instructions: false,
        geometry: false,
      })
      if (answer.ok) {
        const parsed = RouteAnswer.safeParse(answer.body)
        if (parsed.success) return { walk_m: Math.round(parsed.data.routes[0]!.summary.distance) }
      } else if (NO_WAY.includes(Refusal.safeParse(answer.body).data?.error.code ?? 0)) return null
      throw failed()
    },
  }
}
