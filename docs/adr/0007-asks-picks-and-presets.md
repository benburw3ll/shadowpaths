# 0007. An ask is dials and chips, and answers with three picks and a wildcard

- Status: Proposed
- Date: 2026-12-31
- Deciders: the owner, the lead
- Builds on: [0003](0003-place-model.md) (decisions 3, 10, 11 and 12) and [0005](0005-drive-time-map-and-address-lookup.md) (decision 4)

## Context

- The owner says how far, how long and what kind of place, and gets somewhere new to walk. ADR 0003 says what may be picked and ADR 0005 says which drives count. Neither says how an ask is made, how many places answer it, or in which order.
- Those three are the owner's to call, and each was an open draft. The first pass needed an answer to build on, so this record takes one for each and says what another answer would change.
- Hard rules 3, 5 and 6 bind every answer: no model call, no pick without a usable spot, a known access and dogs not banned, and no private land.
- A Worker request has 10 ms of CPU ([0001](0001-stack-and-hosting.md), decision 12).

## Decision

### 1. An ask is numbers and tags

- An ask is the start point, minutes of driving, minutes of walking, tags (none means any) and isolated on or off. It is `Ask`, version 1, in `src/shared/contracts/core.ts`.
- It is made with two dials, chips and a toggle. Nothing is typed and nothing calls a model.
- It is stored as text with its version, so another kind of ask is a new version and no new column.
- The device makes its id. The same ask sent again with the same id is one ask; another ask under that id is refused.

### 2. The answer

- Up to `ask.picks` (3) picks, `ask.wildcards` (1) wildcards, `ask.already_been_max` (3) walked places and `ask.extras_max` (1) extras. Each is its own list, and each place says its role, so nothing can pass for a pick that is not one.
- When fewer than `ask.picks` places fit, the answer says so. The band is never widened and no rule is relaxed.
- The answer says when a drive in it is an estimate, and how many parking spots have no drive yet.

### 3. One query finds what fits

It uses the texts of `src/worker/core/pickable.ts` and no second copy of them. All of these hold for a pick, a wildcard and an already been:

- `pickable`;
- the drive to the spot it shows is inside the accepted band. Another spot of the same place does not count;
- `walk_m >= want_m * ask.walk_fit_ratio`;
- with isolated on, its isolated answer is not `no`;
- it has one of the ask's tags, when the ask names any. Only the wildcard may fail this one.

An extra has to be an extra by ADR 0003, decision 10, be in the band, and not have been walked. Its walk, its tags and isolated keep nothing out, since it is only looked at. One with a tag that was asked for comes first.

### 4. The order

A place's score is the sum of three parts, each times a weight that is a setting:

| Part | Value | Weight | Default |
| --- | --- | --- | --- |
| Taste | the score from `scorePlace()`, about -1 to 1 | `ask.rank_taste` | 1 |
| Drive | 1 inside the preferred band, else 0 | `ask.rank_drive` | 0.5 |
| Walk | the shorter of `walk_m` and `want_m` over the longer | `ask.rank_walk` | 0.5 |

- With isolated on, a place whose answer is `unknown` comes after every `yes`, whatever its score, and is marked "not known".
- Places with the same score keep one fixed order.

### 5. The wildcard

- It is chosen after the picks, from the places that fit and are not picks, on purpose outside the usual: the one whose tags the owner has walked least. A place is as usual as its most walked tag. Of two as unusual, one outside the ask's tags comes first.
- Its reason is its own: the tag of its that the owner has walked least, and how often. A place with no tags has nothing to say, so it is never the wildcard.

### 6. What is kept

- Each ask is a row in `asks`, and each place shown is a row in `ask_picks` with its role, rank, drive and reasons. Choosing a place sets `chosen_at` on it and clears it on the others of that ask.
- Reading a stored ask answers ids and not places. What a place is like now is asked of the place, so a place that has since become private can't come back through an old ask.
- It also answers what each of those places may be shown as now, from the same texts as decision 3: a pick that has since been walked is an already been, and a place that may no longer be shown, or whose spot no longer counts, has no role.
- The last answer and the chosen place are also kept on the owner's device, and read there with no signal. With a signal that copy is checked against the stored ask each time the Ask tab opens: what has no role is taken off the device, and what has been walked moves to already been.

### 7. Presets

A preset is a name, an ask and its place in the order. One tap fills the dials. It is saved from the form as it stands. A preset whose start point is no longer in use fills in Home.

## Consequences

- The same ask gives the same picks until something is walked, a card is filled in or new places arrive. There is no chance in it, so "show me others" needs a rule of its own.
- With no walks logged, every tag has been walked equally little, so the wildcard is only the best place outside the ask's tags, or the next best when the ask names none. It gets odder as walks are logged.
- The weights are settings, so the balance can be tuned without a build. Taste has to stay near -1 to 1 for the defaults to mean what they say.
- Every place in the band is scored in the Worker. Hundreds are cheap. If a band ever holds many thousands, the drive and the walk move into the query and only the best go to taste.

## Alternatives considered

**An ask typed as a sentence.** A model would turn it into the same numbers and tags. It costs money and seconds for each ask, needs a signal and a cap, and can misread. If the owner wants it, the sentence becomes an `Ask` before decision 3, and nothing after it changes.

**One pick, or a long list.** One pick is a coin toss when it is wrong, and a long list hands the choosing back. The counts are settings, so another number is a changed row and not a build.

**No wildcard, or one drawn by chance.** With no wildcard, taste narrows what is shown a little more after each walk. A draw by chance can't say why it is there, and every place shown has to.

**Walked places among the picks.** The owner asks for somewhere new, so these stay beside the picks and marked.

**Widening the band when too few fit.** It would answer another question than the one asked. The owner can turn the dial.
