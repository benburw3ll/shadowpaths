# Shadowpaths architecture

Nothing is built yet. This is the planned shape, and O1's ADRs decide each part before it is built.

**The app** is one website that installs to a phone's home screen and also opens on a desktop. One Cloudflare Worker serves it, with Cloudflare Access in front so that only the owner gets in. It is the shape the owner's other hosted app already runs on.

**The database** holds everything that is the owner's: Home, the place list, the parking spots, the walks and their cards, the asks and the taste. It is the only home for that data. The repo is public, so none of it is ever in git, and tests and screenshots use invented places.

**The place list** is the heart of it. A place has a name, a location, tags, an access status, a source, the date it was last checked and at least one parking spot with its kind. Places come in from sources: open data sets, the import of the owner's old chat thread, a dig, or the owner typing one in. A new place is a candidate until a check gives it a parking spot and an access status; only then can it be picked.

**An ask** filters the place list: drive time from the start point (with a flex of 5 to 10 minutes either way), walk length, tags, isolated, and the cooldown on places already walked. What passes is ranked by taste, and a few picks come back, each with its parking spot, what is there, why it was chosen and a button that hands the parking spot to the phone's navigation. A suggestion is never a drawn route.

**A walk** is logged with a card: a rating, a few tick-boxes and a note. The cards feed the taste, which re-ranks later picks and is shown on a page the owner can correct.

**A dig** is the one place a model does research: the owner presses a button, a model looks on the web for odd places that fit the ask, each find is checked against map data, and the ones that pass join the place list. Every model call goes through one module that counts and caps it.

## Roadmap

**The aim:** the owner opens Shadowpaths on their phone, says how far they want to drive and what kind of place they are in the mood for, and gets a few places they have not walked, each with a real place to park; afterwards one card logs the walk, and the next ask is better for it.

**How the plan is laid out.** The outcomes sit in lanes, and the order of the tables below is the build order. The Project's Milestones board shows the same lanes, with one card per milestone. The owner drags a card to change the order, and these tables follow the board.

### Everyday

v1, and whatever using it turns up.

| Milestone                   | Outcome                                                                                                         | Status  |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | ------- |
| O1 Decide the shape         | The decisions everything else builds on, written as ADRs before anything is built twice                         | Started |
| O2 A home on the phone      | The app is live behind the owner's sign-in, installs to the phone, opens on a desktop, and Home is set          | Planned |
| O3 The walk log             | A walk is logged with its card in under a minute, and every walk shows in a list and on a map                   | Planned |
| O4 The old thread, imported | Every place the old chat thread named is in the place list, and the owner has ticked which ones they walked     | Planned |
| O5 The place list           | Sources fill the list with checked places inside the usual drive range, each with tags, access and parking      | Planned |
| O6 Ask and pick             | An ask returns a few picks with parking, the reason and a navigate button, and walked places wait out a cooldown | Planned |
| O7 Dig for something new    | A button sends a model to research new places for one ask, checks each find and keeps the ones that pass        | Planned |
| O8 Taste                    | The cards re-rank the picks, each pick says why, and a taste page shows what was learned and takes corrections  | Planned |

### Advanced

v1.1. Each waits its turn after v1.

| Milestone                 | Outcome                                                                                   | Status  |
| ------------------------- | ----------------------------------------------------------------------------------------- | ------- |
| O9 Conditions (v1.1)      | Weather, season, daylight and hunting seasons shape the picks                             | Planned |
| O10 Away from home (v1.1) | An ask from any typed address works as well as one from Home, with that region's sources  | Planned |

### Later and parked

| Milestone                | Outcome                                                                     | Status  |
| ------------------------ | --------------------------------------------------------------------------- | ------- |
| O11 The journal (later)  | Photos and a written entry per walk: a keepsake of every walk with the dog  | Planned |

### Done

None yet.

The work is kept as GitHub milestones with the same codes, and the planning board is the Shadowpaths Project. Each item has an Area, a Version and a Build order, which is the outcome's place in the tables above, lane by lane.

**Versions follow the milestone title.** No suffix is **v1**, `(v1.1)` is the next board, `(later)` is Later. An issue labelled `later` is v1.1 and does not hold its outcome open; `parked` is Later. An outcome is done when the owner has used it, not when its PRs merged.

**Why this order.** O1 comes first because the place model, the sources and the hosting are expensive to change once data exists. O2 proves the hosting, the sign-in and the phone install with almost no features, so every later outcome lands on a live app the owner can open. O3 and O4 come before any suggestion because the first thing the old thread lacked was a record: the log starts the history, and the import fills it with the years already walked, which also seeds the place list and tells the cooldown what to hold back. O5 fills the list from sources, and O6 can only pick from a list that has parking and access on every place. O7 waits until the checks from O5 exist, because a dig's finds are only safe once they can be checked. O8 comes last in v1 because taste needs cards to learn from, and those pile up while O3 to O7 are in use. Conditions and other regions make good picks better, so they follow v1. The journal is a different kind of thing and waits.
