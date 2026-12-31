// The pick rule, as one text (docs/adr/0003, decision 10; hard rules 5 and 6). FROZEN after wave 1.
//
// The query that builds picks uses this text and so does the test of the rule. No other code
// decides what can be picked: join `places p` and put `PICKABLE_SQL` in the WHERE. Every text here
// names the place `p` and a parking spot `s`.

/** A parking spot that counts: a person can walk from it to the place. Being near is never enough. */
export const USABLE_SPOT_SQL = `s.state = 'ok' AND s.reach <> 'unknown'`

const HAS_USABLE_SPOT_SQL = `EXISTS (
      SELECT 1 FROM parking_spots s
      WHERE s.place_id = p.id
        AND ${USABLE_SPOT_SQL}
    )`

/** pickable(p) */
export const PICKABLE_SQL = `(
    p.state  = 'checked'
AND p.access = 'walkable'
AND p.dogs  <> 'banned'
AND ${HAS_USABLE_SPOT_SQL}
)`

/**
 * An extra: a rare standout to look at from the road. It is never a pick and never counted as one
 * (hard rule 6).
 */
export const EXTRA_SQL = `(
    p.state    = 'checked'
AND p.access   = 'view-only'
AND p.standout = 1
AND ${HAS_USABLE_SPOT_SQL}
)`

/** A place is walked when at least one walk points at it. A pick is pickable and not walked. */
export const WALKED_SQL = `EXISTS (SELECT 1 FROM walks w WHERE w.place_id = p.id)`

/**
 * The id of the spot a pick shows: the preferred usable spot, or else the usable spot with the
 * shortest way to the place on foot. A spot whose way has no length comes after those that do.
 */
export const SHOWN_SPOT_ID_SQL = `(
      SELECT s.id FROM parking_spots s
      WHERE s.place_id = p.id
        AND ${USABLE_SPOT_SQL}
      ORDER BY s.preferred DESC, s.walk_to_place_m IS NULL, s.walk_to_place_m, s.id
      LIMIT 1
    )`

/** `USABLE_SPOT_SQL` for a row already in hand. A test proves the two agree. */
export function isUsableSpot(spot: { state: string; reach: string }): boolean {
  return spot.state === 'ok' && spot.reach !== 'unknown'
}
