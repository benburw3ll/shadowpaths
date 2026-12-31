# 0009. Corrections from the official pages: what ADRs 0004, 0005 and 0006 got wrong about the services they use

- Status: Proposed
- Date: 2026-12-31
- Deciders: the owner, the lead
- Narrows: [0004](0004-sources.md), [0005](0005-drive-time-map-and-address-lookup.md) and [0006](0006-the-dig.md), only in the lines named below. "Additions from the build" also adds to [0003](0003-place-model.md)

## Context

Those three records were written from search summaries and from the pages that could be read on 2026-12-30. Before anything was built on them, every service's own pages were read again, and each service that answers without a key was asked one small question about open ocean. Most facts held. The ones below did not, or were missing.

This record replaces only the lines it names. Every decision in the three records stands. The additions near the end are not corrections: they are what the build needed that ADRs 0003 and 0006 did not say.

## Decision

### Facts that change what is built

1. **The drive-time service has a new host** (ADR 0005, decision 1). The host most examples name answers "410 Gone" ([notice](https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912)). The app calls `https://api.heigit.org/openrouteservice/v2/`, and the base address is a setting.
2. **The page's referrer policy is `strict-origin-when-cross-origin`,** not `no-referrer` (ADR 0005, decision 5, and the row "Tiles" of decision 9). The tile service tells web apps apart by the `Referer` header ([terms](https://openfreemap.org/tos/)). Only the app's origin is sent, never a path, so the tile host still learns nothing about a place or an ask.
3. **The ceiling on a dig's searches holds only when the model calls the tools itself** (ADR 0006, decision 1). `max_uses` counts one request, under the default caller ([web search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)). Each tool is sent with `allowed_callers: ["direct"]`, and the ledger counts what the answer says was used.
4. **The first state agency's adapter is unblocked** (ADR 0004, decision 1 and the last consequence). Its [data licence](https://www.dnr.state.mn.us/sitetools/data_software_license.html) has been read in full: private use with the credit it asks for is allowed.
5. **Dog rules are keyed by the state as well as the kind of land** (ADR 0004, decision 6, the table under "Dogs"). One state bans dogs from most natural areas and the next allows them in most of its own ([natural areas](https://dnr.wisconsin.gov/topic/Lands/NaturalAreas/pets.html)), and the lead is 8 feet there and 6 here ([pets in parks](https://dnr.wisconsin.gov/topic/parks/rules/pets)). A state's row speaks only for that state. A state with no rows is `unknown`, and federal land has one row for the whole country. The rows, each with its link, are in `src/worker/features/check/dogs.ts`.
6. **Three of that table's rows change.**
   - State parks: the ban in buildings and on beaches is in [Minnesota Rules 6100.1100](https://www.revisor.mn.gov/rules/6100.1100/), not on the park page.
   - State forests: the [forest page](https://www.dnr.state.mn.us/state-forests/rules.html) the record cites has no dog rule. Dogs are `allowed`, with the note "on a lead of 6 feet or less in campgrounds and day-use areas".
   - Army Corps land: pets are also banned from swimming beaches and playgrounds ([36 CFR 327.11](https://www.ecfr.gov/current/title-36/section-327.11)), and the note says so.
7. **A pull-off is `parking=layby`** (ADR 0004, decision 6, "Where spots come from"). The spelling `lay_by` has no uses on the map ([tag counts](https://taginfo.openstreetmap.org/keys/parking#values)).
8. **The map of one place comes from another instance** (ADR 0004, decision 1, row `osm`, and the alternative "The Overpass API for whole states"). The main instance strongly discourages apps that only read from it ([wiki](https://wiki.openstreetmap.org/wiki/Overpass_API)). The default is `https://overpass.private.coffee/api/interpreter`, whose terms welcome any project, and the address is the setting `sources.map_url`. It is often too busy and says so with a web page, so the status is read before the body. A failed question is asked once more after 10 seconds, and then the place is "not checked".
9. **Public land is read from the service, for one point and for a whole state** (ADR 0004, decision 1, row `padus`). The state files hold no format the app can read without a database library: they are a geodatabase and a map-viewer file ([downloads](https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-download)). A pull pages through the service, 2,000 records at a time, into a file in the private folder, and reads that file ([services](https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-web-services)).
   - The layer is `Manager_Name_PADUS`. The one named for public access merges its shapes and has no state.
   - Only land that is owned counts (`Category` is `Fee`). The other shapes can cover private land.
   - The address is the setting `sources.land_url`.
10. **The fallback router allows less than the record says** (ADR 0005, "Alternatives considered"). Its [terms](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) now ask for about 10 requests a minute on average, each started by a person. It stays an alternative and nothing calls it.

### Facts that were missing

11. **The map library is at version 6,** which is ES modules only and needs its worker's address set under Vite ([migration guide](https://github.com/maplibre/maplibre-gl-js/blob/main/docs/guides/v5-to-v6-migration-guide.md)) (ADR 0005, decision 5).
12. **A browser can't call the address lookup.** It sends no cross-origin headers, so only the Worker calls it, as the record already has it ([API](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html)) (ADR 0005, decision 6).
13. **Blocked sites are bare domains,** on both of the dig's tools (ADR 0006, decision 1). The curated site whose terms could not be read has been read: they allow no copying or compiling ([terms](https://www.atlasobscura.com/terms)), so it stays blocked (ADR 0004, decision 1).
14. **Drive times carry the share-alike licence CC BY-SA 4.0, and personal data may not be sent** ([terms](https://account.heigit.org/info/tos)) (ADR 0005, decision 1). Storing results is not forbidden, and the list is never shared. The origin sent is rounded and carries no label.

### What building it changed

15. **Set Home confirms a typed address by its words** (ADR 0005, decisions 6 and 9). The address the lookup matched is shown as text, and a map opens only when the owner asks to move the pin. A map drawn there by itself would tell the tile service where Home is, which decision 9 rules out. So "confirm on the map" in issue #28 was built as "confirm by address".
16. **The register brings in old works only** (ADR 0004, decision 3, "In the register: any listing"). Most listings are houses, banks and churches, and each one by a road would be an extra, which are meant to be rare. A listing that matches no place in the list comes in only when its name says mill, mine, bridge, kiln, furnace, quarry, elevator, fort, depot or ruins. The others are counted and left out. A listing that matches a place is always kept with it.
17. **Wikidata is not asked for mines, quarries or dams** (ADR 0004, decision 3). An item seldom says whether it is still worked, and a quarry counts there as a kind of mine. The open map brings the old ones, by tags that say they are old.
18. **"The same unit of public land" means all along the line** (ADR 0004, decision 6, reach `adjacent`). One unit can be in parts with private land in between, so the whole straight line from the spot to the place has to lie on it. Beyond 75 m, a way on foot that the map holds goes first, and the spot is then `routed`.

### Facts still not proven

19. These are not relied on, and a page that settles one is added to this list:
    - The Park Service's own page on its material being in the public domain did not show that wording when read (ADR 0004, row `nrhp`).
    - Whether the 50 outside calls start again at each step of a dig (ADR 0006, decision 9). The dig stays under 50 in all.
    - The address lookup's real rate limit (ADR 0005, decision 6).

## Additions from the build

Each names the file that holds it.

### To ADR 0006, the dig

20. **A cache has a price too** (decision 2). A model's row in `ai.prices` may hold `cache_read_per_mtok_usd` and `cache_write_per_mtok_usd`. For the model a dig uses they are $0.20 and $8, the dearer of the provider's two write prices ([price list](https://platform.claude.com/docs/en/about-claude/pricing)). A dig asks for no cache, so these only make sure that nothing billed goes uncounted. With no price of its own, a read counts as input and a write as twice input. In `src/shared/settings/ai.ts` and `src/worker/features/digs/model/ledger.ts`.
21. **A dig is refused for four more reasons** (decision 5, and `fail_reason` in decision 10). The full list is in `src/shared/contracts/digs.ts`.
    - `no-price`: the model has no row in `ai.prices`. In `src/worker/features/digs/model/ledger.ts`.
    - `no-batch`: `ai.dig_mode` is `batch`, and only the direct way is built. In the same file.
    - `no-key`: the model's key is not placed. In `src/worker/features/digs/model/index.ts`.
    - `no-states`: no state that is on touches the box. In `src/worker/features/digs/routes.ts`.
22. **A dig that started and failed says why** (decision 10). Besides the ledger's own words, `fail_reason` may be `model-error`, `timeout`, `max-tokens`, `refusal`, `schema`, `paused`, `bad-answer` or `interrupted`. In `src/shared/contracts/digs.ts`.
23. **A find is dropped for two more reasons** (decision 4). `not-checked`: the map or the drive time could not be read. The dig asks once more after a minute, and then lets the find go. `private`: the find is on private ground, so it is saved as a retired place and never shown. In `src/worker/features/digs/checks.ts` and `src/worker/features/digs/job.ts`.
24. **The map is asked more often than the record counts** (decision 9). The finds are looked at two in a step, with one map query for each two, so that no step has the map around all of them to read. One more query, for all the finds together, reads the roads at the parking spots they claim, which is how a claimed spot on a motorway or a trunk road is left out. A look at two finds is 8 calls at most: the map query, which the check sends once more when it fails, a land query for each find and two walking checks for each. With the drives and the roads that is 34 calls at most for 8 finds, and 42 for 10, the most that `ai.dig_max_finds` may be. The model's calls come on top, 3 at the default of `ai.dig_max_continues`. Once in a dig a look that brought nothing is made again, for 4 calls more at most. So a dig makes 41 calls at most for 8 finds and 49 for 10. In `src/worker/features/digs/checks.ts`, `src/worker/features/digs/job.ts` and `src/worker/features/check/run.ts`.
25. **A request that was turned away costs nothing** (decision 5, rule 5). When the provider refuses a request before any model runs (a bad key, a limit reached, a request it can't take), its ledger row settles at zero. After a fault at the provider, a timeout or a lost connection the model may have run, so the row keeps counting what it held. In `src/worker/features/digs/model/client.ts` and `src/worker/features/digs/model/index.ts`.
26. **A late answer is waited for, to know its cost** (decision 9). Past `ai.dig_timeout_min` a dig is failed. A request that is under way then is given 15 minutes more, only so that its cost can be settled, and until then the next dig is refused as `busy`. In `src/worker/features/digs/model/ledger.ts` and `src/worker/features/digs/job.ts`.

### To ADR 0003, the place model

27. **A card needs only its rating** (decision 7, "a card with all five answers"). [ADR 0008](0008-taste.md), decision 10, has the reason. The other answers may be `null`, which means not answered and changes nothing on the place. In `src/shared/contracts/walks.ts` and `src/worker/features/walks/card-effects.ts`.
28. **Putting a card right takes back only what it did** (decision 13, the last line). When an answer is changed or its walk is removed, what that answer did to the place is undone, unless a later word has replaced it, and a `checks` row says so. A place that never again retired does not come back by itself: that is an action of the owner's own. In `src/worker/features/walks/card-effects.ts` and `src/worker/features/walks/walks.ts`.
29. **"Not the same" is kept as a `checks` row** (decision 5). When the owner says that a place from the seed is not the one offered as its match, the row has the fact `location`, the source `owner` and the value `not:<the other place's id>`. It is no evidence of where the place is, so code that shows where a location came from has to leave these rows out, as `src/worker/features/places/view.ts` does. In `src/worker/features/seed/review.ts`.
30. **Only the owner settles an access problem** (decision 13, the row "Access problem: yes"). The record lets a recheck on evidence newer than the card do it. The build is stricter: a data set never writes over a card, however new its evidence, so the place stays `unknown` until the owner says on its page whether they may be there. What the check found is still kept as a `checks` row. In `mayReplace` in `src/worker/core/places.ts`.
31. **A data set never loosens what a dig read** (decision 9). When a page a dig read says that dogs are banned, or that a place is only to look at, a check or a pull that finds otherwise leaves a `checks` row and changes nothing. Only the owner changes it, on the place's page or, for the access, with a card. Taking a card back goes through the same history by the same rule. In the same function.
32. **The check writes `isolated` as well** (decision 14, step 2, which names six facts). Its guess is the seventh. In `src/worker/features/check/run.ts`.

### To ADR 0007, the ask

33. **A chosen place that has been walked is let go** (decision 6). It has nothing left to be chosen for, so the device forgets it the next time the Ask tab opens with a signal. A place chosen from "you've already been", to walk it again, stays chosen. In `src/app/features/ask/recheck.ts`.

### To what the issues say

34. **Undoing what retired a place brings it back** (issue #31 names only "bring this place back"). Three more things take a place out of `retired` when never again put it there: Undo of the walk, a rating of the seed's that is changed away from never again or unticked, and a walk of the seed's that is tied to another place or to none. Deleting a walk later does not. Each writes a `checks` row with the fact `state` and the source `owner`, as "bring this place back" does. In `src/worker/features/walks/walks.ts` and `src/worker/features/seed/review.ts`.
35. **The last dig is a link** (issue #45 says that it shows the next time the app opens). It stands under the dig button on the picks screen once a dig has ended, and in Settings. In `src/app/features/digs/DigButton.tsx` and `src/app/features/digs/index.ts`.

## Consequences

- A place in a state with no rows shows its dogs as not known until the rows are read and added, which is a few lines for each state.
- A pull of public land needs the service to answer for each page. A pull that stops partway through a file starts that file again.
- The check of one place depends on a service run by volunteers that is often busy. A place then stays as it was, and the button can be pressed again.
- Two more addresses are settings, so a service that moves is a change of a setting and not a release.

## Alternatives considered

**Editing the three records in place.** The record of what was believed, and on what evidence, would be lost, and an accepted record is changed only by a later one.

**Reading the state's geodatabase file.** It holds the same rows. It needs a native library on the owner's machine, for one file read a few times a year.

**Keeping the main map instance as the default.** It answered more reliably on the day it was tried. Its community asks apps like this one to go elsewhere, and the owner can still set it.
