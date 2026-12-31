import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDatabase, env } from '../../../../tests/worker/db.ts'
import { driveServiceOf, driveTimeSeam } from './index.ts'
import { openRouteService } from './openrouteservice.ts'

/** A start point as the owner's device knows it: far more exact than anything that may be sent. */
const HOME = { lat: 30.512345, lon: -39.498765 }
const SPOTS = [
  { lat: 30.5611, lon: -39.4142 },
  { lat: 30.62, lon: -39.31 },
  { lat: 30.9, lon: -39.9 },
]

/** The service's answers in the shape its docs give, cut to what is read and a little more. */
const matrix = {
  durations: [[448.82, 600, null]],
  distances: [[7911.4, 12000.6, null]],
  sources: [{ location: [-39.5, 30.51], snapped_distance: 12.4 }],
  metadata: { service: 'matrix' },
}
const route = { routes: [{ summary: { distance: 212.6, duration: 153.1 }, bbox: [] }], metadata: { service: 'routing' } }

/** Answers every request the same way and keeps what was asked. */
function service(answer: () => Response | Promise<Response>) {
  const asked: { url: string; headers: Headers; body: string }[] = []
  const seam = openRouteService({
    key: 'a-made-up-key',
    db: env.DB,
    call: async (input, init) => {
      asked.push({ url: String(input), headers: new Headers(init?.headers), body: String(init?.body) })
      return answer()
    },
  })
  return { seam, asked }
}

beforeEach(emptyDatabase)

describe('openrouteservice', () => {
  it('sends the request its docs name, once, and reads whole minutes rounded up', async () => {
    const { seam, asked } = service(() => Response.json(matrix))
    expect(await seam.matrix(HOME, SPOTS)).toEqual([{ drive_min: 8, drive_m: 7911, method: 'routed' }, { drive_min: 10, drive_m: 12001, method: 'routed' }, null])
    expect(asked).toHaveLength(1)
    expect(asked[0]!.url).toBe('https://api.heigit.org/openrouteservice/v2/matrix/driving-car')
    expect(asked[0]!.headers.get('authorization')).toBe('a-made-up-key')
    expect(JSON.parse(asked[0]!.body)).toEqual({
      locations: [[-39.5, 30.51], [-39.4142, 30.5611], [-39.31, 30.62], [-39.9, 30.9]],
      sources: ['0'],
      destinations: ['1', '2', '3'],
      metrics: ['duration', 'distance'],
    })
  })

  it("never sends the start point's own coordinates", async () => {
    const { seam, asked } = service(() => Response.json(matrix))
    await seam.matrix(HOME, SPOTS)
    const sent = asked.map((request) => `${request.url} ${request.body} ${[...request.headers].join(' ')}`).join('\n')
    for (const exact of ['30.512345', '39.498765', '30.512', '39.498', '39.499']) expect(sent).not.toContain(exact)
  })

  it('finds the way on foot, or says there is none', async () => {
    const { seam, asked } = service(() => Response.json(route))
    expect(await seam.footRoute(SPOTS[0]!, SPOTS[1]!)).toEqual({ walk_m: 213 })
    expect(asked[0]!.url).toBe('https://api.heigit.org/openrouteservice/v2/directions/foot-walking')
    expect(JSON.parse(asked[0]!.body)).toMatchObject({ coordinates: [[-39.4142, 30.5611], [-39.31, 30.62]], radiuses: [150, 150] })
    for (const code of [2009, 2010]) {
      const none = service(() => Response.json({ error: { code, message: 'no route' } }, { status: 404 }))
      expect(await none.seam.footRoute(SPOTS[0]!, SPOTS[1]!)).toBeNull()
    }
  })

  it('throws with no key too, as when it is down: "no way" is only ever said by the service', async () => {
    const noKey = { ...env, REAL_SERVICES: 'drive', ORS_API_KEY: undefined }
    expect(driveServiceOf(noKey)).toBeNull()
    await expect(driveTimeSeam(noKey).footRoute(SPOTS[0]!, SPOTS[1]!)).rejects.toThrow('no key')
    await expect(driveTimeSeam(noKey).matrix(HOME, SPOTS)).rejects.toThrow('no key')
  })

  it('throws when it is down, over its quota or refuses the key, asks once, and quotes nothing', async () => {
    const failing = [
      () => Promise.reject(new Error('could not send 30.51,-39.5')),
      () => Response.json({ error: 'Rate limit exceeded' }, { status: 429 }),
      () => Response.json({ error: 'Access to this API has been disallowed' }, { status: 403 }),
      () => new Response('<h1>Busy</h1>', { status: 502 }),
      () => Response.json({ durations: [[60]], distances: [[1000]] }),
    ]
    for (const answer of failing) {
      const { seam, asked } = service(answer)
      const errors = [await seam.matrix(HOME, SPOTS).catch((error: unknown) => error), await seam.footRoute(SPOTS[0]!, SPOTS[1]!).catch((error: unknown) => error)]
      for (const error of errors) {
        expect((error as Error).message).toBe('the drive-time service did not answer')
        expect((error as Error).cause).toBeUndefined()
      }
      expect(asked).toHaveLength(2)
    }
  })
})
