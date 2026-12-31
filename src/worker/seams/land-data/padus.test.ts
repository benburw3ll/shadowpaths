// The land data's adapter: the request it builds, the answers it takes, and which kind of land each
// record is. No call leaves the machine.
import { describe, expect, it } from 'vitest'
import { HERE, at } from '../../../../fixtures/check/scene.ts'
import { PadusRow, landKindOf, padusLandData, unitOf } from './padus.ts'

const row = (over: Partial<PadusRow> = {}) => PadusRow.parse({ Unit_Nm: 'Example State Forest', Pub_Access: 'OA', Access_Src: 'Example Agency', Mang_Type: 'STAT', Mang_Name: 'SDNR', Des_Tp: 'SRMA', Category: 'Fee', ...over })

function adapter(answer: Response | Error) {
  const sent: { url: string; init: RequestInit }[] = []
  const call = (async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    if (answer instanceof Error) throw answer
    return answer
  }) as typeof fetch
  return { sent, land: padusLandData({ settings: async () => ({ url: 'https://land.example.com/0', contact: '' }), call }) }
}

it('asks for the owned units at one point, naming the app', async () => {
  const { sent, land } = adapter(Response.json({ features: [{ attributes: row() }] }))
  expect(await land.unitsAt(HERE)).toMatchObject([{ source: 'padus', name: 'Example State Forest', land_kind: 'state-forest', access: 'open', access_by_kind: false }])
  const { url, init } = sent[0]!
  expect(url).toBe('https://land.example.com/0/query')
  expect(new Headers(init.headers).get('user-agent')).toMatch(/^Shadowpaths\//)
  expect(Object.fromEntries(new URLSearchParams(init.body as string))).toMatchObject({
    geometry: `${HERE.lon.toFixed(6)},${HERE.lat.toFixed(6)}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    where: "Category='Fee'",
    returnGeometry: 'false',
    f: 'json',
  })
})

it('asks once for the units that hold a whole line, and not for those that lie within it', async () => {
  const { sent, land } = adapter(Response.json({ features: [{ attributes: row() }] }))
  const to = at([0, 600])
  expect(await land.unitsAlong(HERE, to)).toMatchObject([{ name: 'Example State Forest' }])
  expect(sent).toHaveLength(1)
  const { geometry, ...asked } = Object.fromEntries(new URLSearchParams(sent[0]!.init.body as string))
  expect(asked).toMatchObject({ geometryType: 'esriGeometryPolyline', spatialRel: 'esriSpatialRelWithin', inSR: '4326', where: "Category='Fee'" })
  expect(JSON.parse(geometry!)).toEqual({ paths: [[[HERE.lon, HERE.lat], [Number(to.lon.toFixed(6)), Number(to.lat.toFixed(6))]]] })
})

it('throws when the service is down, and when it answers 200 with a fault', async () => {
  for (const answer of [new Error('down'), new Response('', { status: 503 }), Response.json({ error: { code: 400 } })]) await expect(adapter(answer).land.unitsAt(HERE)).rejects.toThrow(/^the land data did not answer$/)
  expect(await adapter(Response.json({ features: [] })).land.unitsAt(HERE)).toEqual([])
})

describe('a record', () => {
  it('says who may enter, and whether that was only set by the kind of land', () => {
    const access = (Pub_Access: string, Access_Src = 'Example Agency') => {
      const unit = unitOf(row({ Pub_Access, Access_Src }))!
      return [unit.access, unit.access_by_kind]
    }
    expect([access('OA'), access('RA'), access('XA'), access('UK'), access('OA', 'GAP - Default')]).toEqual([['open', false], ['restricted', false], ['closed', false], ['unknown', false], ['open', true]])
    // Land under an easement can be somebody's own.
    expect(unitOf(row({ Category: 'Easement' }))).toBeNull()
  })

  it('is of the kind its manager and its name say', () => {
    const kinds = [
      [{ Mang_Name: 'USFS', Mang_Type: 'FED' }, 'national-forest'],
      [{ Mang_Name: 'NPS', Mang_Type: 'FED' }, 'national-park'],
      [{ Mang_Name: 'FWS', Mang_Type: 'FED' }, 'national-wildlife-refuge'],
      [{ Mang_Name: 'USACE', Mang_Type: 'FED' }, 'army-corps'],
      [{}, 'state-forest'],
      [{ Unit_Nm: 'Example State Park', Des_Tp: 'SP' }, 'state-park'],
      [{ Unit_Nm: 'Sample WMA' }, 'state-wildlife-area'],
      [{ Unit_Nm: 'Sample Scientific and Natural Area' }, 'state-natural-area'],
      [{ Unit_Nm: 'Sample State Trail' }, 'state-trail'],
      [{ Unit_Nm: 'Sample Office' }, 'other'],
      [{ Mang_Name: 'CNTY', Mang_Type: 'LOC' }, 'county-park'],
      [{ Mang_Name: 'CITY', Mang_Type: 'LOC' }, 'city-park'],
      [{ Mang_Name: 'REG', Mang_Type: 'LOC' }, 'regional-park'],
      [{ Mang_Name: 'NGO', Mang_Type: 'NGO' }, 'other'],
    ] as const
    for (const [over, kind] of kinds) expect(landKindOf(row(over)), kind).toBe(kind)
  })
})
