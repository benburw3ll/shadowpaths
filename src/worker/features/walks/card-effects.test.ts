// Every row of docs/adr/0003, decision 13, through the API and the real tables.
import { beforeEach, describe, expect, it } from 'vitest'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { type CardAnswers, type PlaceChange, WalkSaved } from '../../../shared/contracts/walks.ts'
import { newId } from '../../../shared/ids.ts'
import { PICKABLE_SQL } from '../../core/pickable.ts'
import { type CheckRow, type PlaceRow, type SpotRow, changePlace, recheckState, setFact } from '../../core/places.ts'

/** Passed the check, with one pull-off a person can walk from and a lot nobody has walked from. */
const MILL = placeId('Example Mill Ruins')
/** Passed the check, with two spots that count. */
const BRICKS = placeId('Fixture Brickworks')

const SILENT: CardAnswers = { rating: 'fine', parking: null, people: null, access_problem: null, would_come_back: null, note: null }

interface Look {
  place: PlaceRow & { pickable: number }
  spot: SpotRow
}

async function spotOf(place: string, usable = true): Promise<string> {
  const [spot] = await rowsOf<{ id: string }>(`SELECT id FROM parking_spots WHERE place_id = ? AND (reach <> 'unknown') = ? ORDER BY preferred DESC, id`, place, usable ? 1 : 0)
  return spot!.id
}
async function look(place: string, spot: string): Promise<Look> {
  return {
    place: (await rowsOf<Look['place']>(`SELECT p.*, ${PICKABLE_SQL} AS pickable FROM places p WHERE p.id = ?`, place))[0]!,
    spot: (await rowsOf<SpotRow>('SELECT * FROM parking_spots WHERE id = ?', spot))[0]!,
  }
}
/** What the cards of a walk wrote in the history. */
const traces = (walk: string) => rowsOf<CheckRow>(`SELECT * FROM checks WHERE source = 'card' AND evidence_note = ? ORDER BY rowid`, walk)

async function log(id: string, place: string, spot: string | null, answers: Partial<CardAnswers>, walked_on = '2026-12-20') {
  const response = await call(`/api/v1/walks/${id}`, { method: 'PUT', json: { walked_on, place_id: place, new_place: null, parking_spot_id: spot, card: { ...SILENT, ...answers } } })
  expect(response.status, await response.clone().text()).toBe(200)
  return WalkSaved.parse(await response.json())
}
const remove = async (id: string) => expect((await call(`/api/v1/walks/${id}`, { method: 'DELETE' })).status).toBe(200)

beforeEach(() => loadSample({ home: true }))

interface Row {
  answer: string
  place?: string
  /** Whether the walk used the spot that counts, or the one nobody had walked from. */
  usable?: boolean
  card: Partial<CardAnswers>
  /** What is different afterwards. `card` stands for the card's time. */
  then: { place?: Partial<Look['place']>; spot?: Partial<SpotRow> }
  changes: PlaceChange[]
  /** The facts that got a `checks` row. */
  facts: CheckRow['fact'][]
}

const CARD_TIME = 'the card’s time'

const DECISION_13: Row[] = [
  {
    answer: "parking bad, on the place's only usable spot",
    card: { parking: 'bad' },
    then: { spot: { state: 'flagged', checked_at: CARD_TIME }, place: { state: 'candidate', pickable: 0 } },
    changes: ['spot-flagged', 'no-spot-left', 'needs-check'],
    facts: ['parking'],
  },
  { answer: 'parking bad, with another usable spot left', place: BRICKS, card: { parking: 'bad' }, then: { spot: { state: 'flagged', checked_at: CARD_TIME } }, changes: ['spot-flagged'], facts: ['parking'] },
  { answer: 'parking as described', card: { parking: 'as-described' }, then: { spot: { checked_at: CARD_TIME } }, changes: [], facts: ['parking'] },
  {
    answer: 'parking as described, on a spot nobody had walked from',
    usable: false,
    card: { parking: 'as-described' },
    then: { spot: { checked_at: CARD_TIME, reach: 'confirmed' } },
    changes: ['way-in-confirmed'],
    facts: ['parking', 'reach'],
  },
  {
    answer: 'access problem, yes',
    card: { access_problem: true },
    then: { place: { access: 'unknown', access_source: 'card', access_checked_at: CARD_TIME, state: 'candidate', pickable: 0 } },
    changes: ['access-unknown', 'needs-check'],
    facts: ['access'],
  },
  { answer: 'access problem, no', card: { access_problem: false }, then: { place: { access_checked_at: CARD_TIME } }, changes: [], facts: ['access'] },
  { answer: 'people empty', card: { people: 'empty' }, then: { place: { isolated_cards: 'yes' } }, changes: ['isolated'], facts: ['isolated'] },
  { answer: 'people crowded', card: { people: 'crowded' }, then: { place: { isolated_cards: 'no' } }, changes: ['not-isolated'], facts: ['isolated'] },
  { answer: 'rating never again', card: { rating: 'never-again' }, then: { place: { state: 'retired', retired_reason: 'never-again', pickable: 0 } }, changes: ['place-retired'], facts: ['state'] },
  { answer: 'rating loved, would come back, and a note', card: { rating: 'loved', would_come_back: true, note: 'Owls.' }, then: {}, changes: [], facts: [] },
  { answer: 'rating fine, would not come back', card: { rating: 'fine', would_come_back: false }, then: {}, changes: [], facts: [] },
]

describe('what each answer does to the place', () => {
  it.each(DECISION_13)('$answer', async ({ place = MILL, usable = true, card, then, changes, facts }) => {
    const [id, spot] = [newId(), await spotOf(place, usable)]
    const before = await look(place, spot)
    expect(before.place).toMatchObject({ state: 'checked', pickable: 1 })

    const saved = await log(id, place, spot, card)
    const at = saved.walk.created_at
    const timed = <T extends object>(columns: T) => Object.fromEntries(Object.entries(columns).map(([key, value]) => [key, value === CARD_TIME ? at : value]))
    const after = await look(place, spot)
    // Nothing else moved: the rows are as they were, but for what the table says.
    const { updated_at: _placeTime, ...placeWas } = before.place
    const { updated_at: _spotTime, ...spotWas } = before.spot
    expect(after.place).toMatchObject({ ...placeWas, ...timed(then.place ?? {}) })
    expect(after.spot).toMatchObject({ ...spotWas, ...timed(then.spot ?? {}) })
    expect(saved.changes).toEqual(changes)
    expect((await traces(id)).map((row) => row.fact)).toEqual(facts)

    // Taken back, the place is as it was. Never again is the one that needs an action of its own.
    await remove(id)
    const back = await look(place, spot)
    const stays = facts.includes('state') ? { state: 'retired', retired_reason: 'never-again', pickable: 0 } : {}
    expect(back.place).toMatchObject({ ...placeWas, ...stays })
    expect(back.spot).toMatchObject(spotWas)
  })

  it('leaves a place alone when the walk names no spot, and still retires one that is nowhere yet', async () => {
    const bridge = placeId('Sample Timber Bridge')
    await log(newId(), MILL, null, { parking: 'bad' })
    expect(await rowsOf(`SELECT 1 FROM parking_spots WHERE state = 'flagged' AND place_id = ?`, MILL)).toEqual([])
    await log(newId(), bridge, null, { rating: 'never-again' })
    expect(await rowsOf('SELECT state, retired_reason FROM places WHERE id = ?', bridge)).toEqual([{ state: 'retired', retired_reason: 'never-again' }])
  })
})

describe('isolated, from the cards', () => {
  it.each([
    [['crowded'], 'no'],
    [['crowded', 'empty'], 'no'],
    [['crowded', 'a-few', 'crowded'], 'no'],
    [['empty', 'crowded', 'a-few'], 'yes'],
    [[null, null], null],
    // Only the last three speak.
    [['crowded', 'crowded', 'empty', 'a-few', 'empty'], 'yes'],
  ] as const)('%j gives %s', async (answers, isolated) => {
    for (const [index, people] of answers.entries()) await log(newId(), MILL, null, { people }, `2026-12-0${index + 1}`)
    expect(await rowsOf('SELECT isolated_cards FROM places WHERE id = ?', MILL)).toEqual([{ isolated_cards: isolated }])
  })
})

describe('putting an answer right', () => {
  it("takes back the card's own effect and applies the new answer", async () => {
    const [id, spot] = [newId(), await spotOf(MILL)]
    await log(id, MILL, spot, { parking: 'bad', access_problem: true, people: 'crowded' })
    const { walk, changes } = await log(id, MILL, spot, { parking: 'as-described', access_problem: false, people: 'empty' })
    const after = await look(MILL, spot)
    expect(after.place).toMatchObject({ state: 'checked', access: 'walkable', access_checked_at: walk.created_at, isolated_cards: 'yes', pickable: 1 })
    expect(after.place.access_source).not.toBe('card')
    expect(after.spot).toMatchObject({ state: 'ok', checked_at: walk.created_at })
    expect(changes).toEqual(['spot-cleared', 'access-back', 'isolated'])
  })

  it('moves the effect along when it was another spot', async () => {
    const id = newId()
    const [first, second] = (await rowsOf<{ id: string }>('SELECT id FROM parking_spots WHERE place_id = ? ORDER BY id', BRICKS)).map((row) => row.id)
    await log(id, BRICKS, first!, { parking: 'bad' })
    await log(id, BRICKS, second!, { parking: 'bad' })
    expect(await rowsOf('SELECT id, state FROM parking_spots WHERE place_id = ? ORDER BY id', BRICKS)).toEqual([
      { id: first, state: 'ok' },
      { id: second, state: 'flagged' },
    ])
  })

  it('leaves a later word alone, whether it is the owner’s or another card’s', async () => {
    const [id, other, spot] = [newId(), newId(), await spotOf(MILL)]
    await log(id, MILL, spot, { parking: 'bad', access_problem: true })
    await log(other, MILL, spot, { parking: 'bad' })
    // Later, the owner looks it up and says it is view-only.
    const later = new Date(Date.now() + 60_000).toISOString()
    await changePlace(env.DB, MILL, later, (draft) => setFact(draft, { fact: 'access', value: 'view-only', source: 'owner', checked_at: later }))

    await log(id, MILL, spot, {})
    expect(await look(MILL, spot)).toMatchObject({ place: { access: 'view-only', access_source: 'owner', access_checked_at: later }, spot: { state: 'flagged' } })
    // A card's older visit never writes over the owner's later word either.
    await log(id, MILL, spot, { access_problem: true })
    expect((await look(MILL, spot)).place).toMatchObject({ access: 'view-only', access_source: 'owner' })
    // With the other card gone too, the spot counts again.
    await remove(other)
    expect((await look(MILL, spot)).spot.state).toBe('ok')
  })

  it.each([
    ['the answer is changed', (id: string, spot: string) => log(id, MILL, spot, { access_problem: false })],
    ['the walk is removed', (id: string) => remove(id)],
  ])('never loosens what a dig read when %s', async (_how, takeBack) => {
    const [id, spot] = [newId(), await spotOf(MILL)]
    // A dig reads that the place is only to look at. A check then finds the land open, which changes nothing.
    await changePlace(env.DB, MILL, '2026-12-10T12:00:00.000Z', [
      (draft) => setFact(draft, { fact: 'access', value: 'view-only', source: 'dig', checked_at: '2026-12-10T12:00:00.000Z' }),
      (draft) => setFact(draft, { fact: 'access', value: 'walkable', source: 'padus', checked_at: '2026-12-11T12:00:00.000Z' }),
    ])
    const read = { access: 'view-only', access_source: 'dig', pickable: 0 }
    expect((await look(MILL, spot)).place).toMatchObject(read)
    await log(id, MILL, spot, { access_problem: true })
    expect((await look(MILL, spot)).place).toMatchObject({ access: 'unknown', access_source: 'card' })
    await takeBack(id, spot)
    expect((await look(MILL, spot)).place).toMatchObject(read)
  })
})

describe('the way in, once it is in doubt', () => {
  const later = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
  /** Some 550 m off, so the way on foot has to be found again. */
  const moveThePin = (source: string, at: string) =>
    changePlace(env.DB, MILL, at, (draft) => recheckState(setFact(draft, { fact: 'location', value: { lat: draft.place.lat! + 0.005, lon: draft.place.lon! }, source, checked_at: at }), at))

  it.each(['owner', 'osm'])('goes back into doubt with the card that settled it (the pin moved by: %s)', async (source) => {
    const [older, id, spot] = [newId(), newId(), await spotOf(MILL)]
    // A card from before the move found the parking as described, for the old pin.
    await log(older, MILL, spot, { parking: 'as-described' })
    await env.DB.prepare('UPDATE cards SET created_at = ? WHERE walk_id = ?').bind(later(-2), older).run()
    await moveThePin(source, later(-1))
    expect(await look(MILL, spot)).toMatchObject({ place: { state: 'candidate', pickable: 0 }, spot: { reach: 'unknown' } })
    await log(id, MILL, spot, { parking: 'as-described' })
    expect(await look(MILL, spot)).toMatchObject({ place: { state: 'checked', pickable: 1 }, spot: { reach: 'confirmed' } })
    await remove(id)
    expect(await look(MILL, spot)).toMatchObject({ place: { state: 'candidate', pickable: 0 }, spot: { reach: 'unknown' } })
  })

  it('is not settled by a visit from before, and stays settled while a later card or the owner says so', async () => {
    const [old, fresh, spot] = [newId(), newId(), await spotOf(MILL)]
    await log(old, MILL, spot, {})
    await moveThePin('owner', later(1))
    await log(old, MILL, spot, { parking: 'as-described' })
    expect(await look(MILL, spot)).toMatchObject({ place: { state: 'candidate', pickable: 0 }, spot: { reach: 'unknown' } })
    await remove(old)

    await env.DB.prepare(`UPDATE checks SET checked_at = ? WHERE evidence_note = 'the place moved'`).bind(later(-1)).run()
    await log(fresh, MILL, spot, { parking: 'as-described' })
    const said = later(1)
    await changePlace(env.DB, MILL, said, (draft) => setFact(draft, { fact: 'reach', spot_id: spot, value: 'confirmed', source: 'owner', checked_at: said }))
    await remove(fresh)
    expect(await look(MILL, spot)).toMatchObject({ place: { state: 'checked', pickable: 1 }, spot: { reach: 'confirmed' } })
  })
})

describe('bringing a place back', () => {
  const bringBack = (id: string) => call(`/api/v1/walks/${id}/bring-place-back`, { method: 'POST' })

  it('is the only way out of retired, on the owner’s word', async () => {
    const [id, spot] = [newId(), await spotOf(MILL)]
    await log(id, MILL, spot, { rating: 'never-again' })
    expect((await log(id, MILL, spot, { rating: 'loved' })).walk.place).toMatchObject({ state: 'retired', retired_reason: 'never-again' })

    const back = WalkSaved.parse(await (await bringBack(id)).json())
    expect(back).toMatchObject({ walk: { place: { state: 'checked', retired_reason: null } }, changes: ['place-back'] })
    expect((await look(MILL, spot)).place.pickable).toBe(1)
    expect(await rowsOf(`SELECT value, source FROM checks WHERE place_id = ? AND fact = 'state' ORDER BY rowid`, MILL)).toEqual([
      { value: 'retired', source: 'card' },
      { value: 'checked', source: 'owner' },
    ])
    expect((await bringBack(id)).status).toBe(409)
    expect((await bringBack(newId())).status).toBe(404)
  })
})
