# Shadowpaths architecture

The first pass is built: O2 to O8 are there as code, each tested with a fake behind every outside service. None of it is live, and the owner has not used it yet, so the statuses in the Roadmap stand as they were ("Where things stand" in `AGENTS.md`). This page is the shape O1's ADRs decided, and each paragraph names the record in `docs/adr/` that it follows. What was settled or put right while building is in ADRs 0007, 0008 and 0009.

**The app** is one website that installs to a phone's home screen and also opens on a desktop. Its screens are a React app rendered in the browser, and one Cloudflare Worker serves them and the API from one address. Cloudflare Access sits in front so that only the owner gets in, and the Worker checks the Access token itself on every request, so a route that is set up wrong is still closed. The last picks and the chosen one's parking spot are kept on the owner's device, so they still read with no signal at a trailhead. It is the toolchain the owner's other hosted app already runs on, and it fits Cloudflare's free plan (ADR 0001).

**The database** is one D1 database. It holds everything that is the owner's: Home, the place list, the parking spots, the walks and their cards, the asks and the taste. It is the only home for that data, apart from the last picks on the owner's device. Its tables change only through numbered migrations, each tried on a local database before the hosted one, and a fresh database opens to "set Home" (ADR 0001). The repo is public, so none of it is ever in git: tests and screenshots use one invented region in open ocean, and the seed list, exports and the list of real place names the hooks check sit in a private folder on the owner's machine, outside every checkout (ADR 0002).

**The place list** is the heart of it. A place has a name, a location, tags, an access status, a dogs rule, a rough measure of how much walking it holds and at least one parking spot with its kind. Each of those facts keeps its source and the date it was last checked. Places come in from sources: open data sets, a one-time seed of the places the owner already knew, a dig, or the owner typing one in. A place known only by name, as most of the seed is, stays unlocated until it gets a location. A located place is a candidate until a check gives it a location that resolves, a parking spot a person can walk from (near is not enough: never across a river, a highway or a rail line), an access status with evidence, a dogs rule and a walk size. Only a checked place can be picked, and a place rated never again, found private, gone or a duplicate is retired for good (ADR 0003). Open data comes in two kinds: finders, which bring the odd places (old works, ruins and rail beds from the open map, a register of historic places, a dig), and grounders, which say where walking is legal and what the dogs rule is, and also bring the ordinary parks. It is loaded by a command on the owner's machine, one source and one state at a time, for the list of states the owner has turned on, and never on a schedule (ADR 0004).

**An ask** filters the place list: drive time from the start point (with a flex of 5 to 10 minutes either way), walk length, tags and isolated. Only checked places that are legal to walk, do not ban dogs and have a usable parking spot pass, by one predicate that the pick query and its test share (ADR 0003); a place whose dogs rule is not known passes and says so. What passes is ranked by taste, and a few picks come back, each a place the owner has not walked, with its parking spot, what is there, why it was chosen and a button that hands the parking spot to the phone's own maps app. A walked place that fits may show beside the picks, marked "you've already been"; nothing is hidden for a set time, and only a place rated never again stays out. A view-only place is never a pick. A suggestion is never a drawn route.

**The map, drive times and address lookup** use free and open services, behind one seam each so a service can be swapped without touching the rest, and each seam has a fake so tests never call a live service. A drive time ends at the parking spot. It is worked out once for each start point and parking spot and stored, so an ask is one query and never waits on a service; when the service is down the time is a straight-line estimate and says so. An ask for a number of minutes accepts places within 10 minutes either way and prefers those within 5. Home's exact point is never sent to the drive-time service, which gets a rounded origin. Every box that asks where a place is lists real places and addresses from the open map's search as the owner types, so a known spot is picked with its location. The device asks that search itself, because the search turns the Worker away; it gets the words typed so far and a point near Home rounded to about ten kilometres, and the Worker then says which of the answers are in the place list already. A start point's address never reaches the search: its box lists exact addresses from the Census geocoder, asked by the Worker. A dropped pin sends nothing. The navigate button hands over the parking spot and nothing else (ADR 0005, ADR 0010, ADR 0011).

**A walk** is logged with a card: a rating (loved, fine, never again), four tick-boxes (parking, people, access problem, would come back) and a note. The cards correct the place list: bad parking flags the spot, and a place with no usable spot left drops out until one is rechecked; an access problem makes access unknown until the owner settles it; never again retires the place for good. They also teach which places really are isolated, and feed the taste, which re-ranks later picks and is shown on a page the owner can correct. A past walk from the seed whose place can't be told is kept as a walk with no place, and is never a pick (ADR 0003).

**A dig** is the one place a model does research: the owner presses a button, a model looks on the web for odd places that fit the ask, each find is checked against map data, and the ones that pass join the place list. Nothing runs a dig on a schedule. Every model call goes through one module that writes it in a ledger before it is sent, settles it after, and refuses a dig whose reserve does not fit under the month's cap; a second limit at the model provider stands at the same figure. A dig sends out only a rough box around the ask's reach and the kinds of place wanted, never Home or anything from the list. A find is a claim: code checks its pages were really read, its location, its parking and its access against map data, and the model's word never makes a place walkable, a parking spot usable or dogs allowed. A find that can't be checked is dropped and shows only as a count. A dig is a job that runs on by itself while the screen waits or is closed (ADR 0006).

## Roadmap

**The aim:** the owner opens Shadowpaths on their phone, says how far they want to drive and what kind of place they are in the mood for, and gets a few places they have not walked, each with a real place to park; afterwards one card logs the walk, and the next ask is better for it.

**How the plan is laid out.** The outcomes sit in lanes, and the order of the tables below is the build order. The Project's Milestones board shows the same lanes, with one card per milestone. The owner drags a card to change the order, and these tables follow the board.

### Everyday

v1, and whatever using it turns up.

| Milestone                   | Outcome                                                                                                         | Status  |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | ------- |
| O1 Decide the shape         | The decisions everything else builds on, written as ADRs before anything is built twice                         | Started |
| O2 A home on the phone      | The app is live behind the owner's sign-in, installs to the phone, opens on a desktop, and Home is set          | Started |
| O3 The walk log             | A walk is logged with its card in under a minute, and every walk shows in a list and on a map                   | Started |
| O4 Places already walked    | The places the owner already knew are loaded once as a private seed, and the owner has ticked which they walked | Started |
| O5 The place list           | Sources fill the list with checked places inside the usual drive range, each with tags, access and parking      | Started |
| O6 Ask and pick             | An ask returns a few picks not yet walked, with parking, the reason and a navigate button; walked ones are marked | Started |
| O7 Dig for something new    | A button sends a model to research new places for one ask, checks each find and keeps the ones that pass        | Started |
| O8 Taste                    | The cards re-rank the picks, each pick says why, and a taste page shows what was learned and takes corrections  | Started |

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

**Why this order.** O1 comes first because the place model, the sources and the hosting are expensive to change once data exists. O2 proves the hosting, the sign-in and the phone install with almost no features, so every later outcome lands on a live app the owner can open. O3 and O4 come before any suggestion because a record is the first thing the owner lacked: the log starts the history, and the one-time seed fills it with the years already walked, which also starts the place list and tells an ask which places are already been. The seed is a development step, loaded once from a private file, and not a feature of the app. O5 fills the list from sources, and O6 can only pick from a list that has parking and access on every place. O7 waits until the checks from O5 exist, because a dig's finds are only safe once they can be checked. O8 comes last in v1 because taste needs cards to learn from, and those pile up while O3 to O7 are in use. Conditions and other regions make good picks better, so they follow v1. The journal is a different kind of thing and waits.
