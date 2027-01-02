# Decision records

Why Shadowpaths is built the way it is. One file per decision, numbered, never edited once accepted: to change one, write a new one that supersedes it. Copy `0000-template.md`.

| ADR | Decision | Status |
| --- | -------- | ------ |
| [0001](0001-stack-and-hosting.md) | The stack and where the app is hosted: a React app rendered in the browser and its API on one Cloudflare Worker, a D1 database, and Cloudflare Access with the Worker checking every request | Accepted |
| [0002](0002-public-repo-and-private-data.md) | What the public repo may hold and where private data lives: the two lists, the private folder, the invented region, the guards, encrypted exports and secrets | Accepted |
| [0003](0003-place-model.md) | The place model: the tables and columns by name, a place's states and the check, parking a person can walk from, the pick rule as one predicate, and what each card answer does | Accepted |
| [0004](0004-sources.md) | Where places come from: each source with its licence, which sources find the odd places, duplicates, which source wins per fact, the recipe from candidate to checked, and the list of states | Accepted |
| [0005](0005-drive-time-map-and-address-lookup.md) | Drive time, the map and address lookup: one free and open service each, drive times stored for each parking spot, the flex rule, the estimate when a service is down, the navigate link and who sees what | Accepted |
| [0006](0006-the-dig.md) | The dig: the model and its research tools, what one dig costs, the fixed shape of a find, the checks before a find is saved, the ledger and the refusal at the cap, what is sent out and what is logged | Accepted |
| [0007](0007-asks-picks-and-presets.md) | An ask is dials and chips, and answers with three picks and a wildcard | Proposed |
| [0008](0008-taste.md) | Taste is arithmetic over the cards, worked out each time it is read | Proposed |
| [0009](0009-corrections-from-the-official-pages.md) | Corrections from the official pages: what ADRs 0004, 0005 and 0006 got wrong about the services they use | Proposed |
| [0010](0010-finding-a-place-as-it-is-typed.md) | A place or an address is found as it is typed: the open map's search behind every box that asks where something is, the Census geocoder beside it, what is sent and when | Accepted |
| [0011](0011-the-device-asks-the-maps-search.md) | The device asks the map's search itself, because the search turns the Worker away, and a start point's address never reaches it | Accepted |

A decision still to write is an issue with the `adr` label. A call that only the owner can make is a `Decide:` draft on the Project, and each record names the drafts it waits on.
