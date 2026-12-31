# 0003. The place model: places, parking spots, access, dogs and walks

- Status: Accepted (2026-12-30)
- Date: 2026-12-30
- Deciders: the owner, the lead

## Context

Every source writes into the place list and every ask reads it. The rules that make the app worth trusting (no pick without parking, never private land, never where dogs are banned) are enforced here. Once the owner's real history is in these tables, renaming a column is a migration on data that can't be rebuilt, so the names below are the contract. The database is D1, which is SQLite (ADR 0001).

The owner has decided the following, and this record carries it without reopening it:

- A suggestion is a place, its parking spot and what is there. It is never a drawn route.
- Parking: any legal spot counts. Its kind (lot, street, pull-off) is always shown.
- Access is `walkable`, `view-only`, `unknown` or `private`. Only `walkable` is picked. A view-only place shows only as a rare standout extra.
- Dogs is `allowed`, `banned` or `unknown`. `banned` is never picked, and `unknown` is shown as unknown.
- Isolated means few or no people and no narrow path where the owner gets stuck behind other walkers. It is not about other dogs.
- Walk length is asked on every ask, so a place needs a rough measure of how much walking it holds.
- No place is hidden for a set time. A walked place may show as a side option marked "you've already been", and a place rated never again stays out.
- The card: a rating (loved, fine, never again), parking (as described, bad), people (empty, a few, crowded), access problem (yes, no), would come back (yes, no) and a note.

What the places the owner already knew teach, as patterns only:

- **A parking spot can be near and still useless.** A spot across a river from the place is close on a map and no help on foot.
- **The way in can be the hard part.** A place can have one entrance off a highway with nowhere to stop, or an entrance that has to be found on the spot.
- **Many records are a name and nothing else.** No town, no coordinates. A few are not even a name, only a note of what the walk was.

This record does not settle five calls that are the owner's, and it is written so any answer fits:

- "Decide: the tags in v1": which rows the `tags` table starts with, and whether the owner may add their own (decision 4).
- "Decide: how an ask is made" and "Decide: how many picks an ask returns": so there are no tables for asks or picks here (decision 8).
- "Decide: how taste shows up": so there are no taste tables here (decision 8).
- "Decide: whether a pick shows the way in": filed with this record (decision 3).

## Decision

### 1. Conventions

- Tables are plural and `snake_case`. Columns are `snake_case`.
- A stored choice is lower case with hyphens, spelled as `AGENTS.md` "Terms" spells it: `view-only`, `pull-off`, `never-again`. Each such column has a `CHECK` that lists its values.
- `id` is TEXT and the primary key: a UUID version 7 in lower case, made by whoever creates the row (the browser for a walk and its card, the Worker or a loader for the rest).
- A moment is TEXT in ISO 8601, in UTC, ending in `Z`, in a column ending `_at`.
- A calendar day is TEXT as `YYYY-MM-DD`, in a column ending `_on`. It is the day the owner's device showed. No time zone is stored or assumed.
- Distances are whole metres in columns ending `_m`. Durations are whole minutes in columns ending `_min`.
- `lat` and `lon` are REAL, WGS 84, in degrees.
- Yes or no is INTEGER, 0 or 1.
- A column ending `_source`, and every column named `source`, holds a **source key**. ADR 0004 lists the keys of the data sets. Four keys are not data sets: `seed` (the one-time list of places the owner already knew), `owner` (typed or corrected by the owner), `dig` and `card`.
- After the first migration has run on the hosted database, a table or column here is renamed or dropped only by a new ADR.

### 2. `places`

One row is one spot worth walking or looking at.

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | TEXT, primary key | |
| `name` | TEXT, not null | What the place is called |
| `summary` | TEXT | A line or two on what is there. A pick shows it |
| `lat`, `lon` | REAL | Where the thing worth seeing is, never where the car goes. Empty while `state` is `unlocated`, and on a row that was retired from there; never otherwise |
| `state` | TEXT, not null | `unlocated`, `candidate`, `checked` or `retired` (decision 9) |
| `retired_reason` | TEXT | `never-again`, `private`, `gone` or `duplicate`. Set exactly when `state` is `retired` |
| `merged_into_id` | TEXT | The place this one turned out to be. Set exactly when `retired_reason` is `duplicate` |
| `access` | TEXT, not null, default `unknown` | `walkable`, `view-only`, `unknown` or `private` |
| `access_source` | TEXT | The source key the access came from |
| `access_checked_at` | TEXT | When the access was last checked |
| `dogs` | TEXT, not null, default `unknown` | `allowed`, `banned` or `unknown` |
| `dogs_source` | TEXT | The source key the dogs rule came from |
| `dogs_checked_at` | TEXT | When the dogs rule was last checked |
| `dogs_note` | TEXT | The rule's condition, shown beside it: "on a lead", "not on the beach" |
| `land_kind` | TEXT | The kind of land, which the dogs rule is read from. ADR 0004 lists the values |
| `walk_m` | INTEGER | How much walking the place holds, in metres (decision 11) |
| `walk_m_source` | TEXT | The source key the measure came from |
| `isolated_guess` | TEXT, not null, default `unknown` | `yes`, `no` or `unknown`: what the sources suggest (decision 12) |
| `isolated_cards` | TEXT | `yes` or `no` once cards have spoken, else empty (decision 12) |
| `standout` | INTEGER, not null, default 0 | 1 marks a view-only place as worth showing as an extra. Set only by the owner or by the rule in ADR 0004 |
| `source` | TEXT, not null | The source key that first brought the place in |
| `source_ref` | TEXT | That source's own id for the place |
| `created_at`, `updated_at` | TEXT, not null | |

### 3. `parking_spots`

One row is one pin where the car goes. A spot belongs to one place; a lot that serves two places is stored once for each.

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | TEXT, primary key | |
| `place_id` | TEXT, not null | The place it serves |
| `lat`, `lon` | REAL, not null | The pin |
| `kind` | TEXT, not null | `lot`, `street` or `pull-off`. Always shown |
| `state` | TEXT, not null, default `ok` | `ok`, `flagged` (a card said the parking was bad, and it waits for a recheck) or `gone` |
| `reach` | TEXT, not null, default `unknown` | How it is known that a person can walk from the spot to the place: `adjacent`, `routed`, `confirmed` or `unknown` |
| `walk_to_place_m` | INTEGER | Metres on foot from the spot to the place along that way. Empty while `reach` is `unknown` |
| `entrance_lat`, `entrance_lon` | REAL | Where the walk starts from this spot: the gate, the trailhead, the gap in the fence. Empty when it is not known or the spot is at the way in |
| `entrance_note` | TEXT | A line on finding the way in |
| `preferred` | INTEGER, not null, default 0 | 1 on the spot the owner would rather use |
| `note` | TEXT | About the spot itself: "gravel, room for four cars" |
| `source` | TEXT, not null | The source key the spot came from |
| `source_ref` | TEXT | That source's own id for it |
| `checked_at` | TEXT, not null | When the spot was last checked |
| `created_at`, `updated_at` | TEXT, not null | |

- **`reach` is what keeps a spot on the wrong side of a river out.** `adjacent` means the spot is on the place's own land or right beside it with nothing in between. `routed` means map data holds a way on foot from the spot to the place, and `walk_to_place_m` is its length. `confirmed` means the owner or a card said the spot worked. `unknown` means the spot is only near. ADR 0004 has the recipe for each.
- **A usable spot** has `state` `ok` and a `reach` other than `unknown`. Being near is never enough.
- **The spot a pick shows** is the preferred usable spot, or else the usable spot with the smallest `walk_to_place_m`.
- **The way in is stored when it is known, and nothing here requires it.** Whether a pick shows it, and whether a place can be picked without one, is the owner's call: "Decide: whether a pick shows the way in". If the answer is yes, a later record adds it to what a pick shows and, if the owner wants, to the predicate. If the answer is no, the columns stay as facts that the reach check and the navigate link may use. A way in is a point, never a line, so it does not turn a suggestion into a route.

### 4. `tags` and `place_tags`

`tags`: `slug` TEXT primary key, `label` TEXT not null, `sort` INTEGER not null, `active` INTEGER not null default 1, `added_by` TEXT not null (`list` or `owner`), `created_at` TEXT not null.

`place_tags`: `place_id` TEXT not null, `tag_slug` TEXT not null, `source` TEXT not null, `created_at` TEXT not null. The primary key is the pair (`place_id`, `tag_slug`).

- The tags are rows, never code. No code branches on a slug.
- A place may carry any number of tags. A tag that a source offers and that has no row is dropped and counted, never added.
- Which rows the table starts with, and whether the owner can add a row (`added_by` `owner`), wait on "Decide: the tags in v1". Either answer is a change to rows only.
- Isolated is not a tag. It is its own pair of columns (decision 12).

### 5. `place_sources` and `checks`

`place_sources` says which sources know a place: `source` TEXT not null, `source_ref` TEXT not null, `place_id` TEXT not null, `name` TEXT (what that source calls the place), `url` TEXT, `first_seen_at` TEXT not null, `last_seen_at` TEXT not null. The primary key is the pair (`source`, `source_ref`), so one record of a source can never become two places.

`checks` is the history of every fact, and it is only ever added to:

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | TEXT, primary key | |
| `place_id` | TEXT, not null | |
| `parking_spot_id` | TEXT | Set when the fact is about one spot |
| `fact` | TEXT, not null | `location`, `parking`, `reach`, `access`, `dogs`, `walk-m`, `isolated`, or `state` for a retirement and for the owner bringing a place back |
| `value` | TEXT, not null | What was found, in the same words the column uses |
| `source` | TEXT, not null | The source key |
| `evidence_url` | TEXT | The page or record that says so |
| `evidence_note` | TEXT | A line on what it says |
| `checked_at` | TEXT, not null | |

The value in force sits on the place or the spot, beside its `_source` and `_checked_at`. Each time a fact is set or confirmed a `checks` row is added, so every fact says where it came from and when (hard rule 7), and a wrong one can be traced.

### 6. `start_points`

`id` TEXT primary key, `kind` TEXT not null (`home` or `address`), `label` TEXT not null, `address_text` TEXT, `lat` REAL not null, `lon` REAL not null, `active` INTEGER not null default 1, `created_at` TEXT not null.

- Home is the one row with `kind` `home` and `active` 1, and a unique index allows only one. Moving Home adds a row and turns the old one off, so drive times worked out from the old Home are not mistaken for the new.
- A typed address is a row with `kind` `address`.
- A start point is never in git, a log, a web address or an error message (ADR 0002).

### 7. `walks` and `cards`

`walks`, one row for one visit:

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | TEXT, primary key | |
| `place_id` | TEXT | The place walked. Empty only for a seed record whose place can't be told |
| `parking_spot_id` | TEXT | The spot used, when known |
| `walked_on` | TEXT | The day. Empty only when `origin` is `seed` |
| `origin` | TEXT, not null | `log` (logged in the app) or `seed` |
| `memo` | TEXT | For a seed record with no usable name: its own words on what the walk was |
| `created_at` | TEXT, not null | |

`cards`, at most one for a walk:

| Column | Type | Meaning |
| --- | --- | --- |
| `walk_id` | TEXT, primary key | |
| `rating` | TEXT, not null | `loved`, `fine` or `never-again` |
| `parking` | TEXT | `as-described` or `bad` |
| `people` | TEXT | `empty`, `a-few` or `crowded` |
| `access_problem` | INTEGER | 1 for yes |
| `would_come_back` | INTEGER | 1 for yes |
| `note` | TEXT | The owner's own words. No model ever reads it |
| `created_at`, `updated_at` | TEXT, not null | |

- A walk logged in the app has a place, a day and a card with all five answers.
- A seed walk may have less: no day, a card with the rating alone, or no card.
- **A place is walked** when at least one `walks` row points at it.
- **A walk with no place** (`origin` `seed`, `place_id` empty, `memo` set) keeps a past walk that can't be tied to a place. It shows in the walk log as "place not identified", the owner can attach it to a place later, and it can never be a pick, because it is not a place.

### 8. What is not in this record

- Asks, picks and what was shown for an ask: they wait on "Decide: how an ask is made" and "Decide: how many picks an ask returns".
- Taste: it waits on "Decide: how taste shows up".
- `drive_times`: ADR 0005.
- A dig's tables and the cost ledger: ADR 0006.
- `settings`: ADR 0001.

### 9. A place's states, and the check

| State | What it means | A pick? |
| --- | --- | --- |
| `unlocated` | Known by name, with no location yet. It comes only from the seed or the owner. It may have walks. It has no parking spots and is not on the map | Never |
| `candidate` | Has a location and has not passed the check, or has lost something the check needs | Never |
| `checked` | Has passed the check | Only if the predicate of decision 10 holds |
| `retired` | Out for good, with a reason | Never |

**The check.** A place becomes `checked` only when all five hold, each with a `checks` row behind it:

1. **Location.** `lat` and `lon` are set, and the point resolves in map data (ADR 0004).
2. **Parking.** At least one usable spot: `state` `ok`, a kind, a `checked_at`, and a `reach` other than `unknown`.
3. **Access.** `walkable` or `view-only`, with a source and its evidence. `private` retires the place. `unknown` leaves it a candidate.
4. **Dogs.** The rule has been looked up. Any of the three values passes the check; the predicate deals with `banned`.
5. **Walk size.** `walk_m` is set.

**The moves.**

- `unlocated` to `candidate`: the place gets a location, because the owner pins it or accepts a match the app offers from places already in the list. If the match is a place that already has a row, the unlocated row is retired as `duplicate`, `merged_into_id` points at the other, and its walks move there. Finding a location never sends the name to an outside service (ADR 0002).
- `candidate` to `checked`: the check passes.
- `checked` to `candidate`: a card or a recheck takes away something the check needs (decision 13).
- Any state to `retired`: a card rated never again, access found `private`, the place is gone, or it is a duplicate.
- Nothing leaves `retired` by itself. Only the owner's own action on that place can bring it back, to undo a wrong tap.

A test proves the invariant: every row whose `state` is `checked` satisfies all five points.

### 10. The pick rule, as one predicate

The query that builds picks and the test of hard rule 5 use this text, and no other code decides it:

```sql
-- pickable(p)
    p.state  = 'checked'
AND p.access = 'walkable'
AND p.dogs  <> 'banned'
AND EXISTS (
      SELECT 1 FROM parking_spots s
      WHERE s.place_id = p.id
        AND s.state = 'ok'
        AND s.reach <> 'unknown'
    )
```

- **A pick** is a place where `pickable` holds and that is not walked.
- **Already been** is a place where `pickable` holds and that is walked. It may show beside the picks, marked "you've already been".
- **An extra** is a place that is `checked`, has `access` `view-only` and `standout` 1, and has a usable spot. It is marked "look from the road" and is never counted as a pick (hard rule 6).

The cases a test must cover, each differing from the first in one thing:

| Case | `pickable` |
| --- | --- |
| `checked`, `walkable`, dogs `allowed`, one spot `ok` with reach `routed` | Yes |
| The same with dogs `unknown` | Yes, and the pick says the dogs rule is not known |
| The same with dogs `banned` | No |
| The same with access `view-only`, `unknown` or `private` | No |
| The same with no parking spot | No |
| The same with its only spot `flagged` or `gone` | No |
| The same with its only spot's reach `unknown` | No |
| The same with state `candidate`, `unlocated` or `retired` | No |

### 11. How much walking a place holds

- `walk_m` is the metres of path and track inside the place or along it. For a thing beside a road it is the walk there and back from the parking spot. It is never less than 200.
- A source's measure is a start. The owner's correction wins, with `walk_m_source` `owner`.
- An ask's walk length reaches the query as metres, `want_m`. If the owner gives it as time, it is the minutes times the setting `ask.walk_pace_m_per_min` (default 70). How the owner gives it is "Decide: how an ask is made".
- A place fits when `walk_m >= want_m * ask.walk_fit_ratio` (default 0.6). Among places that fit, one closer to `want_m` ranks higher. A place with far more walking than asked still fits: the owner can turn round.

### 12. Isolated

- `isolated_guess` is what the sources suggest: `yes`, `no` or `unknown`. ADR 0004 says what a source can tell.
- `isolated_cards` is what the owner found. It looks at the last three cards for the place that have a people answer: `no` if at least half say `crowded`, else `yes`. With no such card it is empty, so a seed card that holds only a rating says nothing about isolated.
- The cards win. A place's isolated answer is `isolated_cards` when it is set, and `isolated_guess` when it is not.
- An ask with isolated on drops a place whose answer is `no`, keeps one whose answer is `yes`, and keeps one whose answer is `unknown`, ranked after the others and marked "not known".

### 13. What each card answer does to the place

| Answer | What happens |
| --- | --- |
| Parking: bad | The spot the walk used becomes `flagged`. If no usable spot is left, the place goes back to `candidate` until a recheck finds one |
| Parking: as described | The spot's `checked_at` becomes the card's time, and an `unknown` reach becomes `confirmed` |
| Access problem: yes | `access` becomes `unknown` with `access_source` `card`, and the place goes back to `candidate`. A recheck needs evidence newer than the card, or the owner's word. It ends in `walkable`, or in `private` and `retired` if the place was posted or fenced (hard rule 6) |
| Access problem: no | `access_checked_at` becomes the card's time |
| People: empty, a few, crowded | `isolated_cards` is worked out again (decision 12) |
| Rating: never again | The place is `retired` with the reason `never-again`, for good |
| Rating: loved or fine | Nothing changes on the place. Taste reads it |
| Would come back: yes or no | Nothing changes on the place. Taste reads it |
| Note | Stored as written. No model reads it |

Each change adds a `checks` row with the source `card`. Putting right a wrong tap is the owner's own action on the card, and O3 builds it.

### 14. One place, followed through

All names are invented and sit in the region of ADR 0002.

1. **Candidate.** A source brings in "Example Mill Ruins" near Sampletown: a location, the tag for ruins, `access` and `dogs` both `unknown`. `state` is `candidate`. It can't be picked.
2. **Checked.** The check finds a pull-off on the road beside the stream, with a mapped path from it to the walls: a spot with `kind` `pull-off`, `reach` `routed` and `walk_to_place_m` 140. A nearer lot on the far bank is kept out, because no way on foot joins it to the ruins. The land is public and open, so `access` is `walkable`. The land's rule allows dogs on a lead, so `dogs` is `allowed` with the note "on a lead". The paths give `walk_m` 1800. A `checks` row is written for each fact (`location`, `parking`, `reach`, `access`, `dogs` and `walk-m`) and `state` becomes `checked`.
3. **Picked.** An ask for about 40 minutes of driving and about 2,000 m of walking finds it: 37 minutes to the pull-off, `walk_m` 1800 against a need of 1,200, `pickable` true, not walked. It is a pick, shown with its pull-off and what is there.
4. **Walked.** The owner logs the walk with a card: loved, parking as described, people empty, no access problem, would come back. A `walks` row and a `cards` row are written, the spot's `checked_at` moves to today, and `isolated_cards` becomes `yes`.
5. **Already been.** The next ask that fits no longer picks it. It may show beside the picks, marked "you've already been". Had the rating been never again, it would be `retired` and would show nowhere.

Two shorter ones, from the seed:

- "Testbury Quarry Pond" arrives as a name with a rating and nothing else. It is an `unlocated` place with one seed walk. Later the app offers a match to a pond with that name already in the list from open data, and the owner accepts. The unlocated row is retired as a duplicate, its walk moves over, and the pond is now walked.
- A seed record says only "the walk along the old timber bridge". It becomes a walk with no place and that text as its `memo`. It waits in the walk log until the owner attaches it to a place, if ever.

## Consequences

- O2 and O3 can write migrations from this page. O5's loaders, O6's pick query and O7's dig all write and read the same names.
- Parking is harder to pass than "a lot nearby". Fewer places will be `checked`, and none of them will have a spot the owner can't walk from.
- The seed can be loaded as it is. A bare name becomes an unlocated place, a bare note becomes a walk with no place, and neither can reach a pick.
- The way in has a home before the owner decides whether to see it, so the answer needs no change to a table.
- The tags, the ask, the number of picks and the taste can each be decided later without a rename here.
- Every fact costs a `checks` row. The table grows with every check and every card, which is small next to the limits in ADR 0001.
- A shared lot is stored once for each place it serves. That is a little repeated data for a much simpler rule.

## Alternatives considered

**Access and dogs as free text.** A source could say anything, and the pick rule could not be one predicate. Three and four fixed values are what the hard rules are written in.

**Tags fixed in code.** A change to the list would be a release, and the owner's own tags would be impossible. As rows, the list is the owner's to change whichever way the draft is answered.

**Parking as two columns on the place.** A place often has more than one way to park, a card must be able to flag one spot without losing the place, and each spot needs its own source and date.

**Counting any mapped parking within a set distance.** It is the simple rule, and it is the one that can put the parking across a river from the place. `reach` costs one more check and removes that failure.

**The way in as a column on the place.** A place can be entered from more than one side, and which way in matters depends on where the car is. It belongs to the spot.

**A made-up name for a record that has none.** It would put an invented place in the list (hard rule 7). A walk with no place says only what is known.

**Hiding a walked place for a set time.** The owner turned this down. A walked place is never a pick and may always show as already been.

**More states, such as one for "being rechecked".** A place that has lost its parking or its access is a candidate again, and the `checks` rows say why. A fifth state would add a rule and no new behaviour.

**Number ids from the database.** A walk and its card can be made on the phone with no signal only if the phone can make the id. UUID version 7 also sorts by time.
