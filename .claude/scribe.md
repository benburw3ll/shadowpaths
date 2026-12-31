# Scribe notes for Shadowpaths

What the user-level `scribe` skill needs to know about this repo. The board's numbers are in `.claude/board.json`.

## What is true where

| Question | The source that wins |
| --- | --- |
| What the words mean | `AGENTS.md`, "Terms" |
| What must never happen | `AGENTS.md`, "Hard rules" |
| The outcomes, their order and status | `docs/ARCHITECTURE.md`, "Roadmap" (it follows the Milestones board) |
| A decision and its reasons | `docs/adr/` |
| The work list | The Project's issues, in Build order |
| What waits on the owner | The Project's `Decide:`, `Do:`, `Check:` and `Confirm:` drafts |

## Rules for issue text

The repo, its issues and its PRs are public.

- Say "the owner". Never their name or anything about their home. A state may be named (the owner's call, 2026-12-30); nothing finer, so no county, town or real place.
- **Never name a real place the owner has walked or might walk.** Examples are invented: "Example Mill Ruins" in "Sampletown", "Sample County Rail Bed".
- Never paste the owner's seed list or anything taken from it. It holds real places, and it is a private file outside the repo.
- The app has nothing to do with any chat assistant the owner used before. No story, screen or doc names one or builds an import for one.
- Nothing about the dog beyond "the dog".
- Use the terms in `AGENTS.md` as they are written: place, parking spot, access, dogs, tag, ask, pick, already been, walk, card, dig, source, taste, Home.

## What only this repo does

- A story that touches the place list says, in Boundaries, that a place with no parking spot or with access `unknown` or `private` is never a pick (hard rules 5 and 6).
- A story that calls a model says which cap it counts against (hard rule 3) and how its output is checked before it is saved (hard rule 7).
- A milestone card is never work.
