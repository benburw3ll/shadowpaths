// The recipe, case by case: who can walk from a spot to a place, who may be there, and with a dog
// (docs/adr/0004, decision 6; hard rules 5 and 6). Every map here is drawn by hand in the invented
// region, in metres north and east of one point.
import { describe, expect, it } from 'vitest'
import { landRound } from '../../../../fixtures/check/index.ts'
import { type At, HERE, area, at, lot, node, path, ruins, square, way } from '../../../../fixtures/check/scene.ts'
import { LAND_KINDS, type LandKind } from '../../../shared/contracts/core.ts'
import type { LandAccess, LandUnit } from '../../seams/land-data/types.ts'
import type { MapFeature } from '../../seams/map-data/types.ts'
import { aroundOf, stateAt } from './around.ts'
import { DOG_RULES } from './dogs.ts'
import { OSM_KINDS, kindsClaimed, kindsOf } from './kinds.ts'
import { type Rules, type Subject, finish, judge } from './recipe.ts'

const unit = (access: LandAccess, land_kind: LandKind = 'state-forest', more: Partial<LandUnit> = {}): LandUnit => landRound(HERE, 1, { access, land_kind, ref: `${land_kind}-${access}`, ...more }).unit

function check(features: readonly MapFeature[], options: { units?: LandUnit[]; subject?: Partial<Subject>; rules?: Partial<Rules> } = {}) {
  const subject: Subject = { at: HERE, name: 'Example Ruins', kind: null, own_ref: null, notable: false, ...options.subject }
  const rules: Rules = { parking_search_m: 800, parking_walk_max_m: 1000, view_only_max_m: 100, state: 'mn', dogs: DOG_RULES, kinds: OSM_KINDS, ...options.rules }
  const judged = judge(subject, aroundOf(HERE, features), options.units ?? [], rules)
  return { ...finish(judged, judged.spots), resolves: judged.resolves, judged }
}
const spots = (features: readonly MapFeature[], options?: Parameters<typeof check>[1]) => check([ruins(), ...features], options).spots.map(({ reach, walk_to_place_m }) => [reach, walk_to_place_m])

describe('the way from a parking spot', () => {
  it('is adjacent within 75 m with nothing in between, and routed along a mapped way', () => {
    expect(spots([lot(10, [0, 60])])).toEqual([['adjacent', 60]])
    expect(spots([lot(10, [0, 90])])).toEqual([['unknown', null]])
    expect(spots([lot(10, [0, 300]), path(11, [0, 290], [0, 10])])).toEqual([['routed', 300]])
  })

  it('is adjacent anywhere on the same ground, by the outline of the park round both', () => {
    const park = square(20, { leisure: 'park', name: 'Example Park' }, [0, 0], 500)
    expect(spots([park, lot(10, [0, 400])])).toEqual([['adjacent', 400]])
    expect(spots([park, lot(10, [0, 520])])).toEqual([['unknown', null]])
    expect(spots([park, lot(10, [0, 400]), way(30, { waterway: 'river' }, [-900, 200], [900, 200])])).toEqual([['unknown', null]])
  })

  it('is not adjacent when the same ground is in two parts with somebody else\'s in between', () => {
    const parts = (east: number) => Math.abs(east) <= 100 || (east >= 500 && east <= 700)
    const onUnit = ({ lon }: { lon: number }) => parts(((lon - HERE.lon) / (at([0, 1000]).lon - HERE.lon)) * 1000)
    expect(spots([lot(10, [0, 600])], { rules: { onUnit } })).toEqual([['unknown', null]])
    expect(spots([lot(10, [0, 95])], { rules: { onUnit } })).toEqual([['adjacent', 95]])
    // With a mapped way between the two there is a way, whoever owns the field.
    expect(spots([lot(10, [0, 600]), path(11, [0, 600], [0, 0])], { rules: { onUnit } })).toEqual([['routed', 600]])
  })

  it('is one spot for a lot whose edge comes in pieces', () => {
    const edge = (east: number): MapFeature => ({ ...way(10, { amenity: 'parking' }, [-10, east], [10, east]), ref: 'relation/-10' })
    expect(spots([edge(40), edge(60)])).toEqual([['adjacent', 50]])
  })

  it('is no way when it is longer than a kilometre', () => {
    const round = (far: number) => [lot(10, [0, 300]), path(11, [0, 290], [far, 290], [far, 0], [0, 0])]
    expect(spots(round(330))).toEqual([['routed', 960]])
    expect(spots(round(400))).toEqual([['unknown', null]])
  })

  it('is no way when more than 150 m at either end is off the map', () => {
    expect(spots([lot(10, [0, 400]), path(11, [0, 260], [0, 0])])).toEqual([['routed', 400]])
    expect(spots([lot(10, [0, 420]), path(11, [0, 260], [0, 0])])).toEqual([['unknown', null]])
    expect(spots([lot(10, [0, 400]), path(11, [0, 400], [0, 160])])).toEqual([['unknown', null]])
  })

  const between: [string, MapFeature][] = [
    ['a river', way(30, { waterway: 'river' }, [-900, 30], [900, 30])],
    ['a stream', way(30, { waterway: 'stream' }, [-900, 30], [900, 30])],
    ['a lake', area(30, { natural: 'water' }, [-900, 25], [-900, 35], [900, 35], [900, 25])],
    ['a highway', way(30, { highway: 'trunk' }, [-900, 30], [900, 30])],
    ['a rail line', way(30, { railway: 'rail' }, [-900, 30], [900, 30])],
  ]
  it.each(between)('never crosses %s, however near the spot is', (_, line) => {
    expect(spots([lot(10, [0, 70]), line])).toEqual([['unknown', null]])
    // The same with a path that stops short of it on the far side.
    expect(spots([lot(10, [0, 300]), path(11, [0, 290], [0, 40]), line])).toEqual([['unknown', null]])
    // A bridge is on the map as a way of its own, and then there is a way.
    expect(spots([lot(10, [0, 300]), path(11, [0, 290], [0, 40]), way(12, { highway: 'footway', bridge: 'yes' }, [0, 40], [0, 20]), line])).toEqual([['routed', 300]])
  })

  it('never takes the river, the road or the rail line that a place is named after for the place', () => {
    const named = { subject: { name: 'Sample Creek' } }
    const mill = node(1, [0, 0], { historic: 'mill' })
    const reach = (features: readonly MapFeature[]) => check([mill, lot(10, [0, 70]), ...features], named).spots.map(({ reach }) => reach)
    const runs: Record<string, string>[] = [{ waterway: 'river' }, { railway: 'rail' }, { highway: 'primary' }]
    for (const tags of runs) expect(reach([way(30, { ...tags, name: 'Sample Creek' }, [-900, 30], [900, 30])]), JSON.stringify(tags)).toEqual(['unknown'])
    // The same river drawn by its banks, with the pin on this side of it.
    const banks = (tags: Record<string, string>) => area(30, { name: 'Sample Creek', ...tags }, [-900, 25], [-900, 35], [900, 35], [900, 25])
    expect(reach([banks({ natural: 'water', water: 'river' })])).toEqual(['unknown'])
    expect(reach([banks({ waterway: 'riverbank' })])).toEqual(['unknown'])
    // A path that ends out on the water, a pier on the far bank, has not reached the place either.
    expect(check([mill, lot(10, [0, 300]), path(11, [0, 300], [0, 30]), banks({ natural: 'water', water: 'river' })], named).spots).toMatchObject([{ reach: 'unknown' }])
    // A pin on the river is the river, and a pond with the name is the place: their own shore is no bar.
    expect(reach([way(30, { waterway: 'river', name: 'Sample Creek' }, [-900, 0], [900, 0])])).toEqual(['adjacent'])
    expect(reach([banks({ natural: 'water', water: 'pond' })])).toEqual(['adjacent'])
  })

  it('crosses a stream in a culvert and an old rail bed', () => {
    expect(spots([lot(10, [0, 60]), way(30, { waterway: 'stream', tunnel: 'culvert' }, [-900, 30], [900, 30])])).toEqual([['adjacent', 60]])
    expect(spots([lot(10, [0, 60]), way(30, { railway: 'abandoned' }, [-900, 30], [900, 30])])).toEqual([['adjacent', 60]])
  })

  it('never goes along a highway, a private way, or through a private gate', () => {
    const along = (tags: Record<string, string>) => spots([lot(10, [0, 340]), way(11, tags, [0, 290], [0, 10])])
    expect(along({ highway: 'unclassified' })).toEqual([['routed', 340]])
    const closed: Record<string, string>[] = [{ highway: 'trunk' }, { highway: 'motorway' }, { highway: 'track', access: 'private' }, { highway: 'path', foot: 'no' }, { highway: 'service', service: 'driveway' }]
    for (const tags of closed) expect(along(tags), JSON.stringify(tags)).toEqual([['unknown', null]])
    // A private road that walkers are let along by name is a way.
    expect(along({ highway: 'track', access: 'private', foot: 'yes' })).toEqual([['routed', 340]])
    const gate = (tags: Record<string, string>) => spots([lot(10, [0, 300]), path(11, [0, 290], [0, 200], [0, 10]), node(12, [0, 200], { barrier: 'gate', ...tags })])
    expect(gate({})).toEqual([['routed', 300]])
    expect(gate({ access: 'private' })).toEqual([['unknown', null]])
  })

  it('never starts from a spot on a highway, or from parking that is not for us', () => {
    const trunk = way(30, { highway: 'trunk' }, [-900, 60], [900, 60])
    expect(check([ruins(), lot(10, [0, 55]), trunk]).spots).toEqual([])
    // A lot with a road of its own beside the highway is not on the highway.
    expect(spots([lot(10, [0, 40]), trunk, way(31, { highway: 'service' }, [-50, 42], [50, 42])])).toEqual([['adjacent', 40]])
    for (const access of ['private', 'customers', 'permit', 'no']) expect(spots([lot(10, [0, 40], { access })]), access).toEqual([])
  })

  it('keeps the way in, the kind and what the map says of the spot', () => {
    const { spots } = check([ruins(), lot(10, [0, 300], { parking: 'layby', surface: 'gravel', capacity: '4', fee: 'yes' }), path(11, [0, 290], [0, 100], [0, 10]), node(12, [0, 100], { barrier: 'gate', name: 'Example Gate' })])
    expect(spots[0]).toMatchObject({ kind: 'pull-off', note: 'Gravel, room for 4 cars. A fee.', entrance_note: 'Through the gate: Example Gate.', source: 'osm', source_ref: 'node/-10', on_fast_road: false })
    expect(spots[0]!.entrance_lon).toBeCloseTo(at([0, 100]).lon, 5)
    expect(check([ruins(), lot(10, [0, 50], { parking: 'street_side' })]).spots[0]).toMatchObject({ kind: 'street', entrance_lat: null })
  })

  it('keeps the three shortest ways and the nearest spot that is only near', () => {
    const river = way(30, { waterway: 'river' }, [-900, -20], [900, -20])
    const found = check([ruins(), river, lot(10, [0, -50]), lot(11, [0, -60]), ...[70, 60, 50, 40].map((east, i) => lot(20 + i, [0, east]))]).spots
    expect(found.map(({ source_ref }) => source_ref)).toEqual(['node/-23', 'node/-22', 'node/-21', 'node/-10'])
  })
})

describe('who may be at a place', () => {
  const road = (east: number, tags = {}) => way(40, { highway: 'residential', ...tags }, [-600, east], [600, east])
  const access = (features: readonly MapFeature[], units: LandUnit[] = [], subject: Partial<Subject> = {}) => check(features, { units, subject }).access.value

  it('1: is private when the land is closed, or the map says so and no land record says open', () => {
    expect(access([ruins()], [unit('closed')])).toBe('private')
    expect(access([ruins({ access: 'private' })])).toBe('private')
    expect(access([ruins(), square(41, { landuse: 'industrial', access: 'private' }, [0, 0], 200)])).toBe('private')
    expect(access([ruins(), way(42, { highway: 'track', access: 'private' }, [0, 0], [0, 400])])).toBe('private')
    // The strictest unit speaks: being on open land as well does not open a closed one.
    expect(access([ruins()], [unit('open'), unit('closed', 'other')])).toBe('private')
    // A public road beside it makes no private place one to look at.
    expect(access([ruins({ access: 'private' }), road(30)])).toBe('private')
  })

  it('2: is undecided when the land says open and the map says private, or the land is restricted', () => {
    expect(access([ruins({ access: 'private' })], [unit('open')])).toBe('unknown')
    expect(access([ruins()], [unit('restricted')])).toBe('unknown')
    expect(access([ruins(), way(42, { highway: 'path', foot: 'designated' }, [0, 0], [0, 400])], [unit('restricted')])).toBe('unknown')
  })

  it('3: is walkable when the land is open to the public, and says so with its evidence', () => {
    expect(check([ruins()], { units: [unit('open', 'state-forest', { access_by_kind: true })] })).toMatchObject({
      access: { value: 'walkable', source: 'padus', evidence_url: 'https://example.com/padus', evidence_note: expect.stringContaining('by the kind of land') },
      land_kind: 'state-forest',
    })
  })

  it('4: is walkable for a path the map marks for walkers, where the land has nothing to say', () => {
    const trail = (foot: string) => way(42, { highway: 'path', foot }, [0, 0], [0, 400])
    expect(check([ruins(), trail('designated')])).toMatchObject({ access: { value: 'walkable', source: 'osm', evidence_url: 'https://www.openstreetmap.org/way/-42' }, land_kind: 'public-way' })
    expect(access([ruins(), trail('yes')], [unit('unknown')])).toBe('walkable')
    expect(access([ruins(), path(42, [0, 0], [0, 400])])).toBe('unknown')
  })

  it('5: is undecided in every other case: a register listing opens nothing', () => {
    expect(access([ruins({ 'ref:nrhp': '00000000', wikipedia: 'en:Example Ruins' })], [], { notable: true })).toBe('unknown')
    expect(access([ruins()], [unit('unknown')])).toBe('unknown')
  })

  it('is look-from-the-road only within 100 m of a public road, and a standout only when listed', () => {
    expect(access([ruins(), road(95)])).toBe('view-only')
    expect(access([ruins(), road(110)])).toBe('unknown')
    expect(access([ruins(), road(30, { access: 'private' })])).not.toBe('view-only')
    expect(access([ruins(), way(40, { highway: 'trunk' }, [-600, 30], [600, 30])])).toBe('unknown')
    expect(check([ruins(), road(95)]).standout).toBe(false)
    expect(check([ruins(), road(95)], { subject: { notable: true } }).standout).toBe(true)
    expect(check([ruins({ wikipedia: 'en:Example Ruins' }), road(95)]).standout).toBe(true)
    // Somewhere to walk is a place in its own right, listed or not.
    expect(check([ruins(), road(95)], { units: [unit('open')], subject: { notable: true } }).standout).toBe(false)
  })
})

describe('dogs', () => {
  const dogs = (features: readonly MapFeature[], units: LandUnit[] = [], state: string | null = 'mn') => {
    const { dogs, dogs_note } = check(features, { units, rules: { state } })
    return [dogs.value, dogs_note]
  }

  // Every kind of land in the first state, by docs/adr/0004 as docs/adr/0009 corrects it.
  const BY_KIND: Record<LandKind, 'allowed' | 'banned' | 'unknown'> = {
    'state-park': 'allowed',
    'state-forest': 'allowed',
    'state-wildlife-area': 'allowed',
    'state-natural-area': 'banned',
    'state-trail': 'allowed',
    'national-forest': 'allowed',
    'national-park': 'unknown',
    'national-wildlife-refuge': 'unknown',
    'army-corps': 'allowed',
    'county-park': 'unknown',
    'city-park': 'unknown',
    'regional-park': 'unknown',
    'public-way': 'unknown',
    other: 'unknown',
  }
  it.each([...LAND_KINDS])('on land of the kind %s follow its rule, with the page it was read on', (kind) => {
    const found = check([ruins()], { units: [unit('open', kind)] })
    expect(found.dogs.value).toBe(BY_KIND[kind])
    if (BY_KIND[kind] !== 'unknown') expect(found.dogs).toMatchObject({ source: 'padus', evidence_url: expect.stringMatching(/^https:/) })
  })

  it('follow the rule of the state they are in, and of none when the state is not known', () => {
    expect(dogs([ruins()], [unit('open', 'state-natural-area')], 'wi')[0]).toBe('allowed')
    expect(dogs([ruins()], [unit('open', 'state-park')], 'zz')).toEqual(['unknown', null])
    expect(dogs([ruins()], [unit('open', 'state-park')], null)).toEqual(['unknown', null])
    expect(dogs([ruins()], [unit('open', 'national-forest')], null)[0]).toBe('allowed')
  })

  it("follow the place's own tag before its land's rule, and a ban before a yes", () => {
    expect(dogs([ruins({ dog: 'leashed' })], [unit('open', 'state-natural-area')])).toEqual(['allowed', 'on a lead'])
    expect(dogs([ruins({ dog: 'no' })], [unit('open', 'state-forest')])).toEqual(['banned', null])
    const park = (dog: string) => square(20, { leisure: 'park', dog }, [0, 0], 500)
    expect(dogs([ruins(), park('no')], [unit('open', 'state-forest')])[0]).toBe('banned')
    expect(dogs([ruins(), park('yes')], [unit('open', 'state-natural-area')])[0]).toBe('banned')
    expect(dogs([ruins()], [unit('open', 'state-forest'), unit('open', 'state-natural-area')])[0]).toBe('banned')
    expect(dogs([ruins()])).toEqual(['unknown', null])
  })
})

describe('the size of the walk and how quiet it is', () => {
  const metres = (features: readonly MapFeature[], subject: Partial<Subject> = {}) => Number(check([ruins(), ...features], { subject }).walk_m.value)

  it('counts the paths joined to the place, within 400 m of it', () => {
    expect(metres([path(11, [0, 0], [0, 300]), path(12, [0, 300], [200, 300])])).toBe(500)
    expect(metres([path(11, [0, 0], [0, 1000])])).toBe(400)
    expect(metres([path(11, [0, 0], [0, 300]), path(12, [300, 0], [300, 100])])).toBe(300)
  })

  it('counts every path in the park round the place, and a trail that is itself the place whole', () => {
    expect(metres([square(20, { leisure: 'park' }, [0, 0], 900), path(11, [0, 0], [0, 300]), path(12, [600, -800], [600, 800])])).toBe(1900)
    const trail = way(50, { railway: 'abandoned', highway: 'path', name: 'Example Line' }, [0, 0], [0, 6000])
    expect(metres([trail], { name: 'Example Line' })).toBe(6000)
  })

  it('is there and back from the parking when no path is mapped, and never under 200 m', () => {
    expect(metres([lot(10, [0, 300]), way(11, { highway: 'residential' }, [0, 290], [0, 10])])).toBe(600)
    expect(metres([lot(10, [0, 40])])).toBe(200)
    expect(metres([])).toBe(200)
  })

  it('guesses quiet from the land, from what draws people and from the nearest town', () => {
    const quiet = (features: readonly MapFeature[], kind?: LandKind) => check([ruins(), ...features], { units: kind ? [unit('open', kind)] : [] }).isolated.value
    expect(quiet([], 'state-park')).toBe('no')
    expect(quiet([], 'state-forest')).toBe('yes')
    expect(quiet([node(60, [0, 250], { leisure: 'playground' })], 'state-forest')).toBe('no')
    expect(quiet([node(60, [0, 350], { leisure: 'playground' })], 'state-forest')).toBe('yes')
    expect(quiet([])).toBe('yes')
    expect(quiet([square(61, { landuse: 'residential' }, [0, 1100], 300)])).toBe('unknown')
  })
})

describe('what a place is', () => {
  it('resolves by a like name or by the kind claimed, within 300 m', () => {
    const resolves = (where: At, tags: Record<string, string>, subject: Partial<Subject> = {}) => check([node(1, where, tags)], { subject }).resolves
    expect(resolves([0, 0], { name: 'The Example Ruins' })).toBe(true)
    expect(resolves([0, 0], { name: 'Another Name', old_name: 'Example Ruins' })).toBe(true)
    expect(resolves([0, 310], { name: 'Example Ruins' })).toBe(false)
    expect(resolves([0, 200], { historic: 'ruins' })).toBe(false)
    expect(resolves([0, 200], { historic: 'ruins' }, { kind: 'ruins' })).toBe(true)
    expect(resolves([0, 200], { 'abandoned:place': 'hamlet' }, { kind: 'Ghost town' })).toBe(true)
    expect(resolves([0, 200], { historic: 'ruins' }, { kind: 'Ghost town' })).toBe(false)
  })

  it('is odd by the kinds of the map, and not by what is still in use or already gone', () => {
    const tags = (feature: Record<string, string>) => [...new Set(kindsOf(feature, OSM_KINDS).map(({ tag_slug }) => tag_slug))]
    expect(tags({ historic: 'ruins', 'abandoned:building': 'mill' })).toEqual(['ruins', 'abandoned'])
    expect(tags({ railway: 'abandoned' })).toEqual(['rail-bed'])
    expect(tags({ railway: 'razed', 'abandoned:railway': 'rail' })).toEqual([])
    expect(tags({ landuse: 'quarry' })).toEqual([])
    expect(tags({ landuse: 'quarry', disused: 'yes' })).toEqual(['abandoned', 'industrial'])
    expect(tags({ man_made: 'tower', 'tower:type': 'communication' })).toEqual([])
    expect(tags({ disused: 'yes', shop: 'yes' })).toEqual([])
    expect(tags({ abandoned: 'no', amenity: 'cafe' })).toEqual([])
    expect(kindsClaimed('historic=ruins', OSM_KINDS)).toHaveLength(1)
  })

  it('knows its state from the border round it', () => {
    const border = (key: string) => square(70, { boundary: 'administrative', admin_level: '4', 'ISO3166-2': key }, [0, 0], 5000)
    expect(stateAt(aroundOf(HERE, [border('US-ZZ')]))).toBe('zz')
    expect(stateAt(aroundOf(HERE, [ruins()]))).toBeNull()
  })
})
