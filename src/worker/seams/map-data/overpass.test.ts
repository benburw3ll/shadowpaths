// The open map's adapter: the request it builds and the answers it takes. No call leaves the machine.
import { describe, expect, it } from 'vitest'
import { HERE, at } from '../../../../fixtures/check/scene.ts'
import { overpassMapData, overpassQuery, readOverpass } from './overpass.ts'
import { userAgent } from './user-agent.ts'

const POINT = { ref: 'a', ...HERE }
const settings = async () => ({ url: 'https://map.example.com/api/interpreter', contact: '' })
const COUNT = { type: 'count', id: 0, tags: { total: '0' } }

/** The adapter with a stand-in for the network, and the requests it made. */
function adapter(answer: Response | Error, contact = '') {
  const sent: { url: string; init: RequestInit }[] = []
  const call = (async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    if (answer instanceof Error) throw answer
    return answer
  }) as typeof fetch
  return { sent, map: overpassMapData({ settings: async () => ({ ...(await settings()), contact }), call }) }
}

describe('the request', () => {
  it('is one POST for all the points, naming the app and asking for JSON with a time limit', async () => {
    const { sent, map } = adapter(Response.json({ elements: [COUNT, COUNT] }), 'someone@example.com')
    await map.around([POINT, { ref: 'b', ...at([5000, 0]) }], 1000)
    expect(sent).toHaveLength(1)
    const { url, init } = sent[0]!
    expect(url).toBe('https://map.example.com/api/interpreter')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('user-agent')).toBe('Shadowpaths/1.0 (a personal app; someone@example.com)')
    expect(new Headers(init.headers).get('content-type')).toBe('application/x-www-form-urlencoded')
    const query = new URLSearchParams(init.body as string).get('data')!
    expect(query).toMatch(/^\[out:json\]\[timeout:25\]/)
    expect(query.match(/out count;/g)).toHaveLength(2)
    // The two points are asked for, and nothing says what is there or whose question it is.
    expect(query).toContain(`(around:1000,${HERE.lat.toFixed(6)},${HERE.lon.toFixed(6)})`)
  })

  it('asks for everything the check reads', () => {
    const query = overpassQuery([HERE], 1000)
    for (const part of ['"amenity"="parking"', '"highway"', '"waterway"', '"natural"', '"railway"', '"barrier"', '"boundary"="administrative"', 'out tags geom']) expect(query).toContain(part)
  })

  it('asks for the members of a relation, where the edge of a lake is', () => {
    // `out tags` sends a relation with no members, and a lake that is one would not be on the map.
    const relations = overpassQuery([HERE], 1000).split('\n').filter((line) => line.includes('rel['))
    expect(relations).toHaveLength(1)
    expect(relations[0]).toMatch(/rel\["natural"="water"\].*\);out body geom\(30\.\d+,-39\.\d+,30\.\d+,-39\.\d+\);$/)
  })

  it('leaves out sidewalks and crossings, and asks for a house drive only near the pin', () => {
    const query = overpassQuery([HERE], 1000)
    expect(query).toContain('["footway"!~"^(sidewalk|crossing)$"](around:1000,')
    expect(query).toContain('["service"!~"^(parking_aisle|driveway)$"]')
    expect(query).toContain('way["service"="driveway"](around:300,')
  })

  it('names nobody unless the owner set a contact', () => {
    expect(userAgent('')).toBe('Shadowpaths/1.0 (a personal app)')
    expect(userAgent('a\r\nb: c')).toBe('Shadowpaths/1.0 (a personal app; ab: c)')
  })
})

describe('the answer', () => {
  const [a, b, c] = [at([0, 0]), at([0, 100]), at([100, 100])]

  it('becomes points, lines and areas, and the state each point lies in', () => {
    const found = readOverpass(
      {
        elements: [
          { type: 'node', id: -1, ...a, tags: { amenity: 'parking' } },
          { type: 'way', id: -2, tags: { highway: 'path' }, geometry: [a, b, c, a] },
          { type: 'way', id: -3, tags: { natural: 'water' }, geometry: [a, b, c, a] },
          { type: 'relation', id: -4, tags: { natural: 'water' }, members: [{ type: 'way', role: 'outer', geometry: [a, b, null, c, a] }] },
          { type: 'area', id: 3600000005, tags: { admin_level: '4', 'ISO3166-2': 'US-ZZ' } },
          COUNT,
        ],
      },
      [HERE],
    )
    expect(found.map(({ ref, shape }) => [ref, shape.type])).toEqual([
      ['node/-1', 'point'],
      ['way/-2', 'line'],
      ['way/-3', 'area'],
      ['relation/-4', 'line'],
      ['relation/-4', 'line'],
      ['area/3600000005', 'point'],
    ])
    expect(found.at(-1)!.shape).toEqual({ type: 'point', at: HERE })
  })

  it('takes ground with a hole in it as its edges alone, and both shores of a lake with an island', () => {
    const ring = (metres: number) => ([[-metres, -metres], [-metres, metres], [metres, metres], [metres, -metres], [-metres, -metres]] as const).map((corner) => at(corner))
    const relation = (id: number, tags: object, holed: boolean) => ({ type: 'relation', id, tags, members: [{ type: 'way', role: 'outer', geometry: ring(500) }, ...(holed ? [{ type: 'way', role: 'inner', geometry: ring(100) }] : [])] })
    const shapes = (tags: object, holed: boolean) => readOverpass({ elements: [relation(-4, tags, holed), COUNT] }, [HERE]).map(({ shape }) => shape.type)
    expect(shapes({ leisure: 'park' }, false)).toEqual(['area'])
    expect(shapes({ leisure: 'park' }, true)).toEqual(['line'])
    expect(shapes({ natural: 'water' }, true)).toEqual(['line', 'line'])
  })

  it('is refused when it was cut short: half a map would hide a river', () => {
    expect(() => readOverpass({ elements: [COUNT], remark: 'runtime error: Query timed out in "query" at line 3' }, [HERE])).toThrow()
    expect(() => readOverpass({ elements: [] }, [HERE])).toThrow()
    // A relation with no members is a lake that would be missing, and a broken point is no map.
    expect(() => readOverpass({ elements: [{ type: 'relation', id: -4, tags: { natural: 'water' } }, COUNT] }, [HERE])).toThrow()
    expect(() => readOverpass({ elements: [{ type: 'way', id: -2, tags: {}, geometry: [{ lat: '30.5' }] }, COUNT] }, [HERE])).toThrow()
  })

  it('is "did not answer" for a busy page, a refusal and a dead line, and never quotes the question', async () => {
    const busy = new Response('<html>The server is probably too busy</html>', { status: 504, headers: { 'content-type': 'text/html' } })
    for (const answer of [busy, new Response('', { status: 429 }), new Response('<html></html>'), new Error(`failed: ${HERE.lat}`)]) {
      await expect(adapter(answer).map.around([POINT], 1000)).rejects.toThrow(/^the map did not answer$/)
    }
  })

  it('needs no call for no points', async () => {
    const { sent, map } = adapter(new Error('not called'))
    expect(await map.around([], 1000)).toEqual([])
    expect(sent).toEqual([])
  })
})
