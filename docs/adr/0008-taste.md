# 0008. Taste is arithmetic over the cards, worked out each time it is read

- Status: Proposed
- Date: 2026-12-31
- Deciders: the owner, the lead
- Narrows: [0003](0003-place-model.md), decision 7 (an answer on a card may say "not answered")

## Context

After a walk the owner fills in a card: a rating, four short answers and a note (0003, decision 7). A card already corrects the place it speaks of (0003, decision 13). It also says something about the owner: ruins over parks, long walks over short ones, places with nobody there. The aim asks that picks get better with use and that each one says why it was chosen.

What a taste has to satisfy:

- There are few cards. A person walks once or twice a week, so there are dozens of cards, not thousands. One card must say a little and several must say more.
- The owner can see it and put it right. An app that learns in silence can learn the wrong thing.
- It never makes a place a pick. The pick rule (0003, decision 10) comes first, and taste only orders what passed.
- A reason has to be true: it names walks that happened. It holds no score and no percentage, because a number like that says more than a few dozen cards can know.
- No model reads the log, and nobody but the owner reads a note.

The owner has not chosen between the ways taste could show itself. This record takes the recommended one and says what each other answer would change.

## Decision

1. **Taste is worked out from the cards each time it is read.** `loadTaste()` in `src/worker/features/taste/` reads every card with its walk and its place in one grouped query. Nothing learned is stored, so nothing has to be rebuilt when a card changes and nothing goes stale. Only the owner's corrections are kept, in `taste_corrections`.
2. **A signal is one thing a place can be,** with a key: `tag:<slug>`, `isolated:yes` or `isolated:no` (the place's isolated answer), `walk:short`, `walk:medium` or `walk:long` (by `walk_m`), `land:<land_kind>`, and `parking:<kind>` (the spot the walk used, or else the one the place shows). One function turns a place into its signals, for the cards and for the place being scored alike.
3. **Each card votes on every signal its place has.** Loved is 0.7, fine 0.15 and never again -0.7. Would come back adds 0.3 when the answer was yes and takes 0.3 when it was no. A card with the rating alone votes with the rating.
4. **A signal's value** is the sum of its votes over the number of its cards plus 3. So one loved walk gives 0.18, three give 0.35 and ten give 0.54, and a value stays between -1 and 1.
5. **A correction overrides what was learned.** `more` sets 0.8, `less` sets -0.8, and `neutral` leaves the signal out of the score altogether. What was learned goes on being counted, so a correction can be taken back.
6. **A place's score is the mean of the values of its signals.** A signal no card has spoken of counts as 0. With no cards and no corrections every score is 0, and the ask's order is its own.
7. **A pick has up to two reasons:** its strongest signals from 0.1 up. A reason is data: the key, whether it was learned or is a correction, the number of walks and of loved ones, and the place of the latest loved walk behind it. The app turns it into a line, such as "Because you loved 3 walks tagged ruins, like Example Mill Ruins". A learned reason has at least one loved walk behind it, and not only a walk at the very place it is given for. What speaks against a place is in its score and is not a reason.
8. **The numbers are settings** under `taste.` in `src/shared/settings/taste.ts`, with these values as their defaults.
9. **The taste page shows all of it.** Each signal has its words (likes, leans to, no view yet, leans away, avoids) and the counts behind it, and the owner answers with more, as learned, less, or ignore. A change takes effect on the next ask.
10. **An answer on a card may be missing.** A walk is saved with one tap on the rating, because a card that takes longer is a card that isn't filled in. The other four answers and the note are always sent, and `null` says "not answered". Decision 7 of 0003 already allows this for a walk from the seed; now it holds for every walk. A missing answer changes nothing on the place and casts no vote.

## Consequences

- A changed or deleted card changes the next ask with no other step.
- Every read of taste reads every card. At a few hundred cards that is a few hundred rows and well within the free plan. At several thousand it would be time to keep the sums.
- Signals are counted one by one, so taste can't learn "ruins, but only with nobody there". With few cards it would be guessing anyway.
- What most places share, such as parking in a lot, gathers votes fast and says little. It moves every such place by the same amount, so it hardly changes the order, but it can turn up as a reason. If it does so too often, the owner can ignore it, or parking can be left out of the reasons.
- `TasteReason` in `src/shared/contracts/core.ts` needs an optional `example`, or the name of the walk is dropped on the way to the screen and the line falls back to the count.

## Alternatives considered

**Rank quietly.** The same arithmetic, with no reasons and no page. It would be less to build and to look at, but a wrong lean could not be seen or put right. If the owner prefers it, the reasons and the page are hidden and nothing else changes.

**The owner sets the weights.** A slider for each kind of place, and nothing learned. It is exact and it is work, and the cards already hold the answer. If the owner prefers it, the three-way control becomes a slider and `taste_corrections` gains a number; the page and the scoring stay.

**A stored profile, brought up to date by each card.** It reads faster and it can drift from the cards it came from: after an edit, a deletion or a changed setting it would have to be rebuilt.

**A model that reads the cards and the notes.** It could find what the signals miss. It would send the owner's own words to an outside service and spend the budget the dig needs, and its reasons could not be checked against the log.

**A plain average.** Without the 3 silent cards one loved walk would count as much as ten.
