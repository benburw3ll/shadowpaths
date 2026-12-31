import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HERE, type At, at, node, way } from '../../fixtures/check/scene.ts'
import { extractOf } from '../../fixtures/sources/pbf.ts'
import { landPage } from '../../fixtures/sources/index.ts'
import { type Extract, readExtract } from './extract.ts'
import { readLand } from './land.ts'

let folder: string
let extract: Extract
const isOdd = (tags: Record<string, string>) => tags.historic === 'ruins'

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'sp-extract-'))
  const features = [
    node(1, [0, 0], { historic: 'ruins', name: 'Example Mill Ruins' }),
    node(2, [100, 0], { amenity: 'parking' }),
    node(3, [50, 50], { amenity: 'bench' }),
    way(10, { highway: 'path' }, [0, 0], [100, 0]),
    // Two halves of one outline, neither closed and one of them backwards.
    way(20, {}, [4000, 0], [4000, 300], [4300, 300]),
    way(21, {}, [4000, 0], [4300, 0], [4300, 300]),
    // A bank of a wide river, tagged on the relation alone, and a road far from everything.
    way(30, {}, [-300, -900], [-300, 900]),
    way(31, { highway: 'residential' }, [20_000, 0], [20_000, 500]),
  ]
  writeFileSync(
    join(folder, 'zz.osm.pbf'),
    extractOf(features, [
      { ref: 'relation/-40', tags: { type: 'multipolygon', historic: 'ruins', name: 'Sample Works' }, members: [{ ref: 'way/-20', role: 'outer' }, { ref: 'way/-21', role: 'outer' }] },
      { ref: 'relation/-41', tags: { type: 'multipolygon', natural: 'water' }, members: [{ ref: 'way/-30', role: 'outer' }] },
    ]),
  )
  extract = await readExtract(join(folder, 'zz.osm.pbf'), isOdd)
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))

describe('readExtract', () => {
  it('finds the odd things and the parking, and joins an outline from its pieces', () => {
    expect(extract.odd.map(({ ref }) => ref)).toEqual(['node/-1', 'relation/-40'])
    expect(extract.odd[0]).toMatchObject({ tags: { name: 'Example Mill Ruins' }, shape: { type: 'point', at: { lat: expect.closeTo(HERE.lat, 6), lon: expect.closeTo(HERE.lon, 6) } } })
    const works = extract.odd[1]!.shape
    expect(works.type === 'area' && works.outline.length).toBe(5)
    expect(extract.parking.map(({ ref }) => ref)).toEqual(['node/-2'])
  })

  it('reads what the check looks at for the ground around the points, and nothing far off', async () => {
    const map = await extract.around([HERE], 800)
    expect(map.near(HERE).map(({ ref }) => ref).sort()).toEqual(['node/-1', 'node/-2', 'relation/-41', 'way/-10'])
    expect(map.near(HERE).find(({ ref }) => ref === 'relation/-41')).toMatchObject({ tags: { natural: 'water' }, shape: { type: 'line' } })
    expect(map.near(at([20_000, 0]))).toEqual([])
  })

  it('says a broken file is broken', async () => {
    writeFileSync(join(folder, 'broken.osm.pbf'), 'not a map')
    await expect(readExtract(join(folder, 'broken.osm.pbf'), isOdd)).rejects.toThrow('could not be read')
  })
})

describe('readLand', () => {
  it('leaves the hole in a piece of land to whoever owns it', async () => {
    const page = JSON.parse(landPage([{ at: HERE, metres: 1000, name: 'Example State Forest' }])) as { features: { geometry: { coordinates: number[][][] } }[] }
    page.features[0]!.geometry.coordinates.push(([[-200, -200], [-200, 200], [200, 200], [200, -200], [-200, -200]] as At[]).map((corner) => at(corner)).map(({ lat, lon }) => [lon, lat]))
    writeFileSync(join(folder, 'land.ndjson'), `${JSON.stringify(page)}\n`)
    const land = await readLand(join(folder, 'land.ndjson'))
    expect(land.unitsAt(at([500, 0]))).toMatchObject([{ name: 'Example State Forest', access: 'open' }])
    expect(land.unitsAt(HERE)).toEqual([])
    expect([land.isByOpenLand(at([1050, 0])), land.isByOpenLand(at([1300, 0]))]).toEqual([true, false])
  })
})
