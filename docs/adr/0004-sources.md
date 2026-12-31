# 0004. Where places come from: the sources and their licences

- Status: Accepted (2026-12-30)
- Date: 2026-12-30
- Deciders: the owner, the lead

## Context

The app is only as good as its list: odd, abandoned and little-known places that are legal to walk and have somewhere to park. Sources differ in what they know, how far they can be trusted and what their licence allows. No adapter exists yet.

The owner has decided three things, and this record does not reopen them:

- The place list is saved and checked, built from open data, with the dig beside it (ADR 0006).
- Sources are free and open.
- Nothing runs on a schedule to hunt for places.

Three facts shape the rest:

- **Parks data alone gives ordinary places.** Public-land data is mostly parks and trails, and the owner wants more of the odd, abandoned or industrial kind.
- **A parking spot that is merely near can be useless.** It can be across a river from the place, or have no way in.
- **A Worker gets 10 ms of CPU for a request** (ADR 0001), and a state's map data is hundreds of megabytes. Loading it can't happen inside the app.

Two calls are the owner's, and this record fits either answer to each:

- "Decide: where the app has to work" (home range first, or everywhere equally) changes which states are on, which is a setting (decision 8).
- "Decide: the tags in v1" changes which tag a kind of place maps to, which is rows (decision 3).

Every licence and limit below was read on 2026-12-30 from the page linked beside it. Where a page could not be read that day, the line says so, and the adapter for that source is not written until it has been.

## Decision

### 1. The sources

Each licence line links the page it was read from, on 2026-12-30.

| Key | Source | Licence and terms | Used for | How it is fetched | How often |
| --- | --- | --- | --- | --- | --- |
| `osm` | OpenStreetMap | Open Database License 1.0 ([copyright page](https://www.openstreetmap.org/copyright)). Credit is required ([attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)). The duty to share a database made from it applies when that database is used publicly, and this list is private ([licence FAQ](https://osmfoundation.org/wiki/Licence/Licence_and_Legal_FAQ)) | Finding odd places: ruins, abandoned and disused features, old rail beds, industrial land. Also parks and paths, parking, access and dog tags, and the rivers, highways and rail lines that block a walk | In bulk: one state's extract from Geofabrik ([downloads](https://download.geofabrik.de/north-america/us.html), same licence, normally refreshed daily), read on the owner's machine. For one place: a small query to the Overpass API, whose guide asks for under about 10,000 requests and 1 GB a day ([Overpass commons](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html)) | When the owner runs the pull |
| `padus` | PAD-US 4.1, the Protected Areas Database of the United States, from the U.S. Geological Survey | Public domain, released under CC0 ([PAD-US 4](https://www.usgs.gov/data/protected-areas-database-united-states-pad-us-4)) | Where walking is legal: the boundaries of public land, who manages it and its public access field (open, restricted, closed, unknown). Its access is mostly set by the kind of land, not unit by unit, so it is never trusted alone | One state's file, downloaded on the owner's machine ([PAD-US download](https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-download)). For one place: its public query service | When a new version is published and the owner runs the pull |
| `wikidata` | Wikidata, with links to Wikipedia | Wikidata is CC0 ([licensing](https://www.wikidata.org/wiki/Wikidata:Licensing)). Wikipedia's text is under CC BY-SA 4.0 and the GFDL ([Wikipedia: Copyrights](https://en.wikipedia.org/wiki/Wikipedia:Copyrights)), so no article text is copied: the app stores a link | Finding notable odd places and a line on what is there. Tying one place together across sources | Queries to the Wikidata Query Service from the owner's machine, one kind of place and one state at a time. A query may run 60 seconds, five may run at once from one address ([query service manual](https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual)), and a User-Agent that names the app is required ([User-Agent policy](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy)) | When the owner runs the pull |
| `nrhp` | The National Register of Historic Places, from the National Park Service | A public download with no restriction stated ([data downloads](https://www.nps.gov/subjects/nationalregister/data-downloads.htm)); Park Service material is generally public domain ([disclaimer](https://www.nps.gov/aboutus/disclaimer.htm)) | Finding mills, mines, bridges and other old works. A listing says nothing about whether the public may enter, and the data can be years old, so it never sets access | One download on the owner's machine, filtered to the states that are on | When the owner runs the pull |
| `gnis` | The Geographic Names Information System, from the U.S. Geological Survey | Public domain ([copyrights and credits](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits)) | Not used in v1. The current files no longer carry man-made features such as mines, buildings and cemeteries, and the archive that did stopped in 2021 ([GNIS downloads](https://www.usgs.gov/us-board-on-geographic-names/download-gnis-data)). The key is kept for a later look at that archive | | |
| `<state>-<agency>`, first `mn-dnr` | A state's parks agency. The first adapter is Minnesota's Department of Natural Resources, on the [Minnesota Geospatial Commons](https://gis.data.mn.gov/) | The records point to the agency's [data licence agreement](https://www.dnr.state.mn.us/sitetools/data_software_license.html). **Its text could not be read on 2026-12-30** (the page returned only its heading). The adapter is not written until the text has been read and allows private use with the credit it asks for | State parks, state forests, wildlife areas, natural areas and state trails: their boundaries and kind, which the dogs rule is read from (decision 6). One layer also maps the parking lots of wildlife areas | Statewide layers, downloaded on the owner's machine | When the owner runs the pull |
| none | Curated sites about odd places | Read site by site. One such site's terms ban bots, scrapers and data mining ([its terms](https://www.roadsideamerica.com/terms/)); another's terms could not be read on 2026-12-30 | Never copied into the list. A site whose terms ban automated reading, or whose terms have not been read, is also closed to the dig (ADR 0006). Any other is for a dig to read and cite, one place at a time | | |

Four more keys are not data sets (ADR 0003): `seed`, `owner`, `dig` and `card`. The invented region's fixtures use `zz-parks` for the state agency (ADR 0002).

### 2. Which sources find the odd places

Sources do two different jobs, and the list needs both:

- **Finders** bring the odd places: OpenStreetMap's ruins, abandoned and disused features, rail beds and industrial land; Wikidata; the register; the dig; and the owner.
- **Grounders** say where walking is legal and what the dogs rule is: PAD-US and the state agency. They also bring the ordinary parks and trails.

So:

- A park or trail that comes from a grounder gets only the park kinds of tag, so an ask for odd places can leave it out by tag.
- A place gets an odd kind of tag only from a finder.
- The richest ground is where the two meet: an odd feature on or beside open public land, such as ruins in a state forest, a rail bed that is now a trail, or a quarry inside a park. The loader looks there first, because those are the finds that can pass the check.
- Many odd features sit on private land. They end as `unknown`, as a rare `view-only` extra, or are never brought in (decision 3). No share of odd places is promised.
- After every pull the loader prints how many candidates and how many checked places each tag and each source has. If the odd tags are thin, the owner sees it at once, and the dig (ADR 0006) is the tool for it.

### 3. What is odd enough

A place that is not a park enters the list only when all three hold:

1. **It is one of the kinds** in the loader's list. In OpenStreetMap ([tag reference](https://wiki.openstreetmap.org/wiki/Map_features)): `historic=ruins` and other `historic` features, anything with an `abandoned:`, `disused:` or `ruins:` prefix, `railway=abandoned` and `railway=disused`, old works under `man_made` (a chimney, a kiln, a mine shaft, a tower), and `landuse=industrial` or `landuse=quarry` that is no longer worked. In Wikidata: an item whose kind is one of the same things. In the register: any listing.
2. **It can be named** from a source: its own name, or a Wikidata item, a Wikipedia article or a register entry tied to it. A feature with a kind and no name is skipped and counted. No name is ever made up (hard rule 7).
3. **It is not marked private on private land.** A feature tagged `access=private` or `access=no` that is on no public land is not brought in.

The list of kinds, and the tag each kind maps to, are rows that the loader reads, in the table `source_kinds`: `source` TEXT not null, `kind` TEXT not null (the source's own word for the kind, such as `historic=ruins`), `tag_slug` TEXT not null. The primary key is the pair (`source`, `kind`). Which tags exist is "Decide: the tags in v1".

A line, such as a rail bed or a trail, becomes a place at the point where its way in is. A line whose ways in are more than 5 km apart becomes one place for each.

### 4. Duplicates

Two records are one place when any of these holds, tried in order:

1. **The same record:** the same source key and the same id in that source (the key of `place_sources`).
2. **A shared identifier:** an OpenStreetMap feature that names a Wikidata item, or two records that carry the same register number.
3. **Near and alike:** within 150 m of each other, with names that are equal after folding case, punctuation and a short list of filler words.

Otherwise they stay two places. Two that are within 150 m with different names are listed for the owner, who can merge them.

- An unlocated place from the seed matches a located one by name only as an offer, which the owner accepts or not (ADR 0003).
- A record that matches a retired place joins it and stays retired. A place rated never again does not come back because a source lists it.

### 5. Which source wins, fact by fact

| Fact | Who wins |
| --- | --- |
| Name | The owner. Else the source that first brought the place in. What each other source calls it is kept in `place_sources.name` |
| Location | The owner. Else OpenStreetMap's shape. Else Wikidata. Else the register |
| Summary | The owner. Else Wikidata's description. Else a line built from the kind. For a dig's find, the dig's own line. Never text copied from Wikipedia |
| Access | The owner, then a card. Among data sets, the ordered rules of decision 6 |
| Dogs | The owner. Then a rule for that one place. Then the rule for its kind of land. Between two of the same rank, `banned` beats `allowed` |
| Parking | Every source's spots are kept as separate rows. The owner's preferred spot is the one shown |
| Walk size | The owner. Else the measure from mapped paths |
| Tags | Every tag a source may give under decision 2 |

The owner always wins, and a card outranks any data set on what it says (ADR 0003, decision 13).

### 6. From candidate to checked

This is the recipe for the five points of the check in ADR 0003. The loader runs it for a whole pull on the owner's machine. The Worker runs it for one place at a time (a dig's find, or a place the owner typed), using the small queries of decision 1.

**Location.** The point is valid, lies in a state that is on, and the map has data around it.

**Parking.** Near is not enough. A spot is usable only when a person can walk from it to the place.

- **Where spots come from.** Mapped parking within 800 m of the place or its way in (`sources.parking_search_m`): `amenity=parking` is a `lot`, or a `street` spot when it is tagged as street-side or lane parking, or a `pull-off` when it is tagged as a lay-by; the wildlife-area parking lots of the state layer are `lot`. Parking tagged private, for customers or by permit is left out. A fee is allowed and is put in the spot's note.
- **What the map can't give.** Ordinary street parking is not mapped, so a `street` spot or an unmapped `pull-off` comes only from the owner, a card or the seed. A spot that only a dig's page claims is stored with reach `unknown` and does not count until the owner confirms it (ADR 0006).
- **Never where stopping is banned.** A spot on a motorway, a trunk road or their ramps is refused, whatever the source.
- **Reach `adjacent`:** the spot is inside the same unit of public land as the place, or within 75 m of it, and the straight line between them crosses no river, no highway and no rail line in the map.
- **Reach `routed`:** the map holds a way on foot from the spot to the place: along paths, tracks and roads a person may walk, never a motorway or trunk road, never a way tagged `foot=no` or private, and through no gate tagged private. It is at most 1,000 m long (`sources.parking_walk_max_m`). Any stretch at either end that is not on a mapped way is at most 150 m and crosses no river, highway or rail line. The length is stored as `walk_to_place_m`. Where the way passes a mapped gate, entrance or trailhead on the place's side, that point is stored as the way in.
- **Reach `unknown`:** the spot is near and no such way was found. The nearest one is stored so the owner can confirm it, and it does not count.
- With no usable spot, the place stays a candidate.

**Access.** The first rule that fits, in this order:

1. `private` when a land source says the land is closed, or when the map says private or no entry for the place or its way in and no land source says open.
2. Undecided when a land source says open and the map says private or no entry for the place or its way in, since the two disagree. Undecided also when the land's access is "restricted".
3. `walkable` when a land source says the land is open to the public.
4. `walkable` for a public way by designation: a path or trail the map tags for walkers (`foot=designated` or `foot=yes`), where the land source is silent or says "unknown". This is how a rail bed that became a trail gets in.
5. Undecided in every other case. A register listing never makes a place `walkable`.

An undecided place is `view-only` when it lies within 100 m of a public road (`sources.view_only_max_m`), and `unknown` otherwise. Data can't tell whether the place can be seen from the road, so `view-only` is a guess that a card or the owner corrects. `standout` is set only when the place also has a register listing or its own Wikipedia article, which keeps extras rare (hard rule 6).

**Dogs.** The rule comes from the kind of land, `land_kind`, unless the place has its own rule. A `dog` tag on the place in the map is such a rule: `no` is `banned`, and `yes` or `leashed` is `allowed`, with "on a lead" where it says so.

| `land_kind` | Dogs | Note shown, and where the rule was read |
| --- | --- | --- |
| `state-park` | `allowed` | On a lead of 6 feet or less; not in buildings or on beaches. A vehicle permit is needed, which the note says ([state park rules](https://www.dnr.state.mn.us/state-parks/rules.html)) |
| `state-forest` | `allowed` | On a lead ([state forest rules](https://www.dnr.state.mn.us/state_forests/rules.html)) |
| `state-wildlife-area` | `allowed` | On a lead from 16 April to 14 July ([wildlife area rules](https://www.dnr.state.mn.us/wmas/wma-rules.html)) |
| `state-natural-area` | `banned` | Dogs are not allowed at most of them; one that allows dogs gets its own rule ([natural area rules](https://www.dnr.state.mn.us/snas/rules.html)) |
| `state-trail` | `allowed` | On a lead of 6 feet or less ([state trail rules](https://www.dnr.state.mn.us/state-trails/rules.html)) |
| `national-forest` | `allowed` | On a lead of 6 feet or less at developed sites ([36 CFR 261.16](https://www.ecfr.gov/current/title-36/section-261.16)) |
| `army-corps` | `allowed` | On a lead under 6 feet in developed areas ([36 CFR 327.11](https://www.ecfr.gov/current/title-36/section-327.11)) |
| `national-park` | `unknown` | The rule differs park by park ([pets in national parks](https://www.nps.gov/subjects/pets/index.htm)) |
| `national-wildlife-refuge` | `unknown` | The rule differs refuge by refuge, and some ban dogs ([refuge rules on pets](https://www.fws.gov/law/pets-and-other-animals)) |
| `county-park`, `city-park`, `regional-park` | `unknown` | Local rules differ park by park |
| `public-way`, `other`, none | `unknown` | |

The state rows are the first state's, read from its agency's pages. Each state adapter carries its own rows with its own links and dates.

**Walk size.** The metres of mapped path and track inside the unit, or joined to the way in and within 400 m of the place. For a thing beside a road, twice `walk_to_place_m`. Never under 200 (ADR 0003).

**Isolated, as a guess.** `no` for a state or national park and for a place with a visitor centre, a campground or a playground within 300 m. `yes` for a wildlife area, a state forest and an odd feature more than 1 km from a town's edge. Else `unknown`. The cards overrule it (ADR 0003).

### 7. How a pull runs

- **A pull is a command on the owner's machine,** one source and one state at a time. Downloads are kept in the private folder (ADR 0002), never in the checkout.
- It reads the download, applies decisions 3 to 6, and writes to the hosted database with the owner's own Cloudflare login. It adds a `checks` row for each fact it sets.
- **It counts the rows it writes and stops for the day at `sources.rows_per_day`** (default 60,000, under the free plan's 100,000 with room for index rows), then carries on at the next run. A first load of a state may take a few days.
- **Nothing schedules it.** The app shows when each source was last pulled for each state, from the table `source_pulls`: `id` TEXT primary key, `source` TEXT not null, `state_key` TEXT not null, `status` TEXT not null (`running`, `paused` at the day's row limit, or `done`), `resume_at` TEXT (where the next run carries on), `rows_written` INTEGER not null, `started_at` TEXT not null, `finished_at` TEXT.
- A place that a later pull no longer finds is not deleted. It is listed for a recheck.
- Each outside call sends a User-Agent that names the app and its version. A contact address is added only if the owner sets one, in settings, never in code.
- One seam for each source, and a fake of each for tests. Tests read fixture files from the invented region and never call a live service.

### 8. The region switch

- `sources.states` is a setting in the database: **a list of state keys,** lower-case postal codes. It is a list because a drive can cross a state line. It starts empty.
- A state that is on gets the national sources filtered to it, and its agency adapter if one has been written. A state with no adapter still works: its state land has the dogs rule `unknown` until an adapter or the owner says otherwise.
- **Which states are on is private.** Code may name any state, as an adapter must. The fixtures use the invented state `zz` (ADR 0002).
- If the owner answers "home range first" to "Decide: where the app has to work", the list holds the states the range touches. If "everywhere equally", it grows. Neither changes code.

### 9. The credit the app shows

- **On the map:** the tile source's credit line, which credits OpenStreetMap and links to its copyright page (ADR 0005).
- **On a "Sources" page,** linked from the map's corner: "© OpenStreetMap contributors"; the Protected Areas Database of the United States, U.S. Geological Survey; Wikidata; the National Register of Historic Places, National Park Service; each state agency whose data is on, in the words its licence asks for; and Geofabrik for the extracts.
- **On each place:** which sources it came from, a link to the evidence, and when each fact was last checked (hard rule 7).

## Consequences

- O5 can write one adapter at a time against this table. The order that serves the owner best is OpenStreetMap with PAD-US first, since together they give the odd features on open land, then Wikidata and the register, then the state agency once its licence has been read.
- The list will hold fewer places than a parking search by distance would give, and each one has a spot the owner can walk from.
- Parks come in tagged as parks, so they can't crowd out the odd places in an ask.
- A first load takes a few days of short runs, because of the free plan's daily write limit.
- Odd places on private land mostly stay out. That is the cost of never sending the owner onto private land (hard rule 6), and the dig is how the rare legal ones are found.
- Two things wait on a page that could not be read: the state agency's licence, and one curated site's terms. Neither blocks O5's first adapters.

## Alternatives considered

**Parks and public-land data only.** It is the easy list to build, and it is mostly ordinary parks and trails. The finders are what change that.

**The nearest mapped parking within a set distance.** It is one query. It is also what puts a car across a river from the place. The reach rule costs a path search for each spot.

**The Overpass API for whole states.** Its guide sets a daily ceiling, and a state's worth of features in many queries would lean on a shared community service. One extract download does the same work once.

**Loading inside the Worker.** A request has 10 ms of CPU. A state's extract does not fit.

**A refresh on a schedule.** The owner decided that nothing hunts for places on a schedule. Map data about ruins changes slowly, and a pull by hand a few times a year is enough.

**One state as the setting.** A drive can cross a state line. A list costs nothing more.

**Copying from curated sites about odd places.** They have the best finds, and their terms either ban automated copying or could not be read. A dig reading one page for one place, where terms allow, keeps the app honest.

**The official place-name data as a finder.** It once listed mines, mills and ghost towns. The current files no longer carry man-made features.

**Trusting the register or Wikidata for access.** Neither says whether the public may enter. A listed mill is as likely to be someone's house.
