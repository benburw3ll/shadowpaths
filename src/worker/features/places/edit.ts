// The owner's own word on a place: adding one, settling what it lacks, and taking it off the list.
// Every change goes through the place rules with the source `owner`, so no data set writes over it
// (docs/adr/0004, decision 5), and ends in the state the facts give (docs/adr/0003, decision 9).
import type { EditPlace, EditSpot, NewPlaceBody, NewSpotBody, RetirePlace } from '../../../shared/contracts/places.ts'
import { findDuplicate } from '../../core/duplicates.ts'
import { type PlaceMove, PlaceRuleError, bringBack, changePlace, createPlace, describePlace, mergePlaces, preferSpot, putSpot, recheckState, retire, setFact, tagPlace, untagPlace, writesOf } from '../../core/places.ts'
import { type Db, applyWrites } from '../../core/writes.ts'
import { badRequest, conflict, notFound } from '../../lib/errors.ts'
import { refuseTwin } from './near.ts'

const by = (at: string, note?: string | null) => ({ source: 'owner', checked_at: at, evidence_note: note ?? null })

/** Runs moves on one place. What a rule refuses is answered in the rule's own words. */
async function change(db: Db, id: string, at: string, moves: readonly PlaceMove[]): Promise<void> {
  try {
    if ((await changePlace(db, id, at, moves)) === null) throw notFound('There is no such place.')
  } catch (error) {
    throw error instanceof PlaceRuleError ? conflict(error.message) : error
  }
}

const inTheList: PlaceMove = (draft) => {
  if (draft.place.state === 'retired') throw conflict('That place is retired. Bring it back first.')
  return draft
}

const hasSpot =
  (spotId: string): PlaceMove =>
  (draft) => {
    if (!draft.spots.some((spot) => spot.id === spotId)) throw notFound('There is no such parking spot.')
    return draft
  }

/** With a pin it is a candidate, with a name alone it is unlocated. Either way it can't be picked yet. */
export async function addPlace(db: Db, input: NewPlaceBody, at: string): Promise<string> {
  if (input.point) {
    const known = await findDuplicate(db, { name: input.name, ...input.point, refs: [] })
    if (known) throw conflict(known.place.state === 'retired' ? 'That place is in the list already, and it is retired.' : 'That place is in the list already.')
  }
  const draft = recheckState(createPlace({ name: input.name, at_point: input.point, source: 'owner', at }), at)
  await applyWrites(db, writesOf(draft))
  return draft.place.id
}

export async function editPlace(db: Db, id: string, edit: EditPlace, at: string): Promise<void> {
  const moves: PlaceMove[] = [inTheList]
  const { name, summary, standout, tags, point, walk_m, access, dogs } = edit
  if (name !== undefined || summary !== undefined || standout !== undefined) {
    moves.push((draft) => describePlace(draft, { name, summary: summary === '' ? null : summary, standout }, { source: 'owner', at }))
  }
  if (tags !== undefined) moves.push(await tagMove(db, id, tags, at))
  if (point) {
    const known = name ?? (await db.prepare('SELECT name FROM places WHERE id = ?').bind(id).first<{ name: string }>())?.name
    if (known !== undefined) await refuseTwin(db, { id, name: known }, point)
    moves.push((draft) => setFact(draft, { fact: 'location', value: point, ...by(at, 'A pin the owner dropped.') }))
  }
  if (walk_m !== undefined) moves.push((draft) => setFact(draft, { fact: 'walk-m', value: walk_m, ...by(at) }))
  if (access) moves.push((draft) => setFact(draft, { fact: 'access', value: access.value, ...by(at, access.note) }))
  if (dogs) moves.push((draft) => setFact(draft, { fact: 'dogs', value: dogs.value, note: dogs.note || null, ...by(at) }))
  await change(db, id, at, moves)
}

/** Makes the tags the ones asked for. Only a tag that has a row is ever taken. */
async function tagMove(db: Db, id: string, wanted: readonly string[], at: string): Promise<PlaceMove> {
  const [known, held] = await Promise.all([
    db.prepare('SELECT slug FROM tags').bind().all<{ slug: string }>(),
    db.prepare('SELECT tag_slug AS slug FROM place_tags WHERE place_id = ?').bind(id).all<{ slug: string }>(),
  ])
  const slugs = new Set(known.results.map((tag) => tag.slug))
  if (wanted.some((slug) => !slugs.has(slug))) throw badRequest('There is no such kind of place.')
  const has = new Set(held.results.map((tag) => tag.slug))
  const added = wanted.filter((slug) => !has.has(slug))
  const gone = [...has].filter((slug) => !wanted.includes(slug))
  return (draft) => untagPlace(tagPlace(draft, added, { source: 'owner', at, known: slugs }).draft, gone)
}

/** The owner knows this spot, so a person can walk from it: its reach is `confirmed`. */
export async function addSpot(db: Db, id: string, spot: NewSpotBody, at: string): Promise<void> {
  await change(db, id, at, [inTheList, (draft) => putSpot(draft, { lat: spot.lat, lon: spot.lon, kind: spot.kind, note: spot.note || null, reach: 'confirmed', ...by(at) })])
}

export async function editSpot(db: Db, id: string, spotId: string, edit: EditSpot, at: string): Promise<void> {
  const { state, preferred, way_in } = edit
  const moves: PlaceMove[] = [inTheList, hasSpot(spotId)]
  if (state === 'works') {
    moves.push(
      (draft) => setFact(draft, { fact: 'parking', spot_id: spotId, value: 'ok', ...by(at, 'The owner parked there.') }),
      (draft) => setFact(draft, { fact: 'reach', spot_id: spotId, value: 'confirmed', ...by(at, 'The owner walked in from there.') }),
    )
  }
  if (state === 'gone') moves.push((draft) => setFact(draft, { fact: 'parking', spot_id: spotId, value: 'gone', ...by(at) }))
  if (preferred) moves.push((draft) => preferSpot(draft, spotId, at))
  if (way_in !== undefined) {
    moves.push((draft) => {
      const { reach } = draft.spots.find((spot) => spot.id === spotId)!
      // Whoever says where the walk starts knows that it can be walked. Only a `confirmed` spot keeps
      // its way in when its own source is read again.
      const value = way_in && reach !== 'unknown' ? 'confirmed' : reach
      return setFact(draft, { fact: 'reach', spot_id: spotId, value, way_in: way_in && { ...way_in, note: way_in.note || null }, ...by(at, 'The owner set the way in.') })
    })
  }
  await change(db, id, at, moves)
}

export async function retirePlace(db: Db, id: string, how: RetirePlace, at: string): Promise<void> {
  if (how.reason !== 'duplicate') return change(db, id, at, [inTheList, (draft) => retire(draft, how.reason, by(at, how.note || null))])
  try {
    if ((await mergePlaces(db, id, how.into, at)) === null) throw notFound('There is no such place.')
  } catch (error) {
    throw error instanceof PlaceRuleError ? conflict(error.message) : error
  }
}

/** The owner's own undo. One that was private comes back with its access not known. */
export const bringPlaceBack = (db: Db, id: string, at: string): Promise<void> => change(db, id, at, [(draft) => bringBack(draft, at)])
