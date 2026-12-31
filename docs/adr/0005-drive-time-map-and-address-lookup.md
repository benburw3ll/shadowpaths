# 0005. Drive time, the map and address lookup with free and open services

- Status: Accepted (2026-12-30)
- Date: 2026-12-30
- Deciders: the owner, the lead

## Context

The owner asks for a walk "roughly 40 minutes away". So every ask needs the drive time from the start point to each place's parking spot, a map to show the picks on, and a way to turn a typed address into a point.

The owner has decided four things, and this record does not reopen them:

- The services are free and open. There is no paid maps account, and no account that needs a card.
- The navigate button opens the phone's own maps app.
- A drive time flexes 5 to 10 minutes either way.
- Home comes from a typed address.

Free services come with limits and terms. Each one below was read on 2026-12-30 from the page linked beside it. Two pages of the drive-time service could not be read that day, and decision 1 says what follows from that.

Other facts that matter here:

- A request to the Worker has 10 ms of CPU and may make 50 calls out (ADR 0001).
- Home must not leave the database except in the calls a record names (ADR 0002). This record names them, in decision 9.
- Tests never call a live service.

None of the open drafts changes this record. "Decide: how an ask is made" decides how the owner gives the drive time; whatever the answer, it reaches the rule in decision 4 as a number of minutes. "Decide: where the app has to work" changes how many parking spots there are, which decision 1 handles in batches.

## Decision

### 1. Drive time is worked out once and stored

- **The service is openrouteservice,** run by HeiGIT, through its matrix endpoint with the car profile. One request takes up to 3,500 pairs of origin and destination ([hosted API restrictions](https://giscience.github.io/openrouteservice/hosted-api-restrictions)), so one start point and thousands of parking spots fit in a single call. Durations come back in seconds ([matrix endpoint](https://giscience.github.io/openrouteservice/api-reference/endpoints/matrix/)).
- **Its key is free and needs an account.** The plans page lists, for the free plan, 500 matrix requests a day and 40 a minute, and 2,000 direction requests a day and 40 a minute. **Those figures come from a search engine's summary of [the plans page](https://account.heigit.org/info/plans), which is drawn by script and could not be read directly on 2026-12-30, and neither could [the terms](https://account.heigit.org/info/tos).** Before the adapter is written, both pages are read for three things: the quotas, that sign-up asks for no card, and that a result may be stored. If sign-up needs a card, this service is out (the owner's rule) and the first alternative below takes its place behind the same seam. If a result may not be stored, a row in `drive_times` is kept only for the day it was worked out, and the rest of this record still holds.
- **When it is worked out.** A row is written when a parking spot becomes usable (ADR 0003) and when a start point is added: one row for each pair of active start point and usable spot. Home rarely moves, so most rows are written once.
- **In batches.** One request to the Worker works out at most `drive.batch_size` spots (default 500) in one call to the service and writes their rows. The screen or the loader asks again until none are left. Spots too far to matter are skipped first: a spot further than `(ask.max_drive_min + ask.flex_accept_min) × 1.9 km` in a straight line can't be inside any ask.
- **An ask never waits on the service.** It reads `drive_times` with one indexed query.
- **When the service is down, slow or over its quota,** the row is written as an estimate from the straight-line distance: `minutes = ceil(km × drive.estimate_detour ÷ drive.estimate_kmh × 60)`, with `drive.estimate_detour` 1.3 and `drive.estimate_kmh` 65. Its `method` is `estimate`, and every screen that shows it says "about" and marks it as an estimate. The next batch run replaces estimates with routed times. The app never retries in a loop.
- **The same service's walking profile** answers one more question: for a single place checked by the Worker, whether there is a way on foot from a parking spot to the place, and how long it is (the reach rule of ADR 0004).

### 2. The drive ends at the parking spot

A drive time is to a parking spot, never to the middle of the place. Each usable spot has its own row, and a pick shows the time to the spot it shows.

### 3. `drive_times`

| Column | Type | Meaning |
| --- | --- | --- |
| `start_point_id` | TEXT, not null | |
| `parking_spot_id` | TEXT, not null | |
| `drive_min` | INTEGER, not null | Minutes of driving with no traffic, rounded up |
| `drive_m` | INTEGER | Metres by road. Empty for an estimate |
| `method` | TEXT, not null | `routed` or `estimate` |
| `computed_at` | TEXT, not null | |

The primary key is the pair (`start_point_id`, `parking_spot_id`). The conventions are ADR 0003's.

### 4. The flex rule

Two settings hold the owner's "5 to 10 minutes either way": `ask.flex_prefer_min` is 5 and `ask.flex_accept_min` is 10. For an ask of `T` minutes:

- a place is **accepted** when `abs(drive_min - T) <= ask.flex_accept_min`;
- it is **preferred** when `abs(drive_min - T) <= ask.flex_prefer_min`;
- a preferred place ranks above an accepted one, other things being equal;
- a place outside the accepted band is not shown for that ask, however good it is;
- the app never widens the band by itself. When too few places are inside it, the app says so.

An estimate is judged by the same rule and stays marked. The cases a test must cover, for `T` of 40:

| `drive_min` | Result |
| --- | --- |
| 35, 40, 45 | Preferred |
| 30, 34, 46, 50 | Accepted |
| 29, 51 | Not shown |

`ask.max_drive_min` (default 120) is the longest drive an ask may name.

### 5. The map on screen

- **The library is MapLibre GL JS,** which is open source under the BSD 3-Clause licence ([its repository](https://github.com/maplibre/maplibre-gl-js)).
- **The tiles are OpenFreeMap's,** with its "liberty" style at `https://tiles.openfreemap.org/styles/liberty` ([quick start](https://openfreemap.org/quick_start/)). Its terms ([terms of service](https://openfreemap.org/tos/)) say the service is free and comes as it is, with no promise that it stays up: it may end at any time without notice. They forbid collecting its data by automated means, apart from a small offline download they describe. The style address needs no key.
- **Its credit is shown in the map's corner:** "OpenFreeMap © OpenMapTiles Data from OpenStreetMap", each name linked as the quick start shows. That line carries the credit OpenStreetMap asks for (ADR 0004).
- **The style address is a setting,** `map.style_url`. If the service ends, another style takes its place with no change to code.
- **No tiles are fetched ahead.** With no signal the map may be blank, and a pick still shows its parking spot's coordinates and its navigate link (ADR 0001).
- The browser fetches the tiles, since a map can't be drawn any other way. The page sets a referrer policy of `no-referrer`, so the tile host is not told the app's address.

### 6. Address lookup

- **The service is the U.S. Census Bureau's geocoder,** with a one-line address: `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress`, with the parameters `address`, `benchmark=Public_AR_Current` and `format=json` ([geocoding services API](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html)). It covers addresses in the United States, Puerto Rico and the Island Areas. The page names no key and no rate limit.
- **It is called only when the owner types an address and presses the button:** once for each press. Nothing is looked up as the owner types.
- **The Worker makes the call,** so the service sees Cloudflare's address and not the phone's. The Worker does not log the request.
- **The result is stored only in the database:** the text, the latitude and the longitude, in `start_points` (ADR 0003). It is not looked up again unless the owner changes it.
- **A pin works too.** The owner may set Home or another start point by dropping a pin on the map, which sends nothing to any lookup service.
- An address outside the service's coverage can't be looked up in v1. A pin still works there.

### 7. The navigate hand-off

The button hands over the parking spot's coordinates and nothing else. Home is never in the link: the maps app starts from where the phone is.

| Where the app is open | The link |
| --- | --- |
| An Apple device (phone, tablet or computer) | `https://maps.apple.com/directions?destination=LAT,LON&mode=driving` ([unified Maps URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls), for iOS 18.4 and macOS 15.4 and later) |
| An Android phone | `https://www.google.com/maps/dir/?api=1&destination=LAT%2CLON&travelmode=driving`, which opens the maps app when it is installed and the browser when it is not, and needs no key ([Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)). A second link, `geo:0,0?q=LAT,LON(Parking)`, lets the phone offer any other maps app ([common intents](https://developer.android.com/guide/components/intents-common#Maps)) |
| Any other desktop | The same `https://www.google.com/maps/dir/` link, which opens in the browser |

- `LAT` and `LON` are decimal degrees with five places.
- The coordinates are also shown as text with a copy button, so any app can be used.
- The label in a link is the word "Parking", never the place's name.
- O6 proves each link on the owner's own phone, since the pages above describe apps and not every browser.

### 8. One seam for each service

| Seam | What it answers | Its fake |
| --- | --- | --- |
| Drive time | Minutes and metres from one origin to many parking spots; a way on foot between two points | Minutes from the straight-line distance by decision 1's formula, always the same for the same input |
| Map style | The style address and its credit line | A plain grid drawn with no network |
| Address lookup | The points an address text may mean | A fixed table of the invented region's addresses (ADR 0002) |

- The rest of the app talks to the seam and never to a service.
- Tests and `pnpm dev` use the fakes. The test runner makes any call to the network fail, so a test can't reach a live service by mistake.

### 9. Who sees what

| Service | Who calls it | What it sees | How that is kept small |
| --- | --- | --- | --- |
| Drive time | The Worker | An origin near the start point, the parking spots, and the key. For a walking check, a parking spot and the place's point | The origin is rounded to `drive.origin_round_decimals` places (default 2, about a kilometre), which moves a drive time by a minute or two, well inside the flex. Home's exact point is never sent |
| Tiles | The browser | The device's network address and which map tiles are drawn | No key, no account, no referrer. The map opens on the picks, not on Home |
| Address lookup | The Worker | The typed address, once | One call for each press. A pin sends nothing |
| Navigate | The phone's maps app | The parking spot, when the owner taps | Nothing is sent until the tap |
| Checks of one place (ADR 0004) | The Worker | A small box of map around a candidate place | Never around Home |

These, and a dig's rough region (ADR 0006), are the only calls in which anything about the owner's whereabouts leaves the database.

## Consequences

- An ask is one query and never fails because a service is down.
- Moving Home, or adding a start point, costs one run of batches before every time is routed. Until then the times are estimates and say so.
- The app holds one key, for drive times. The map and the address lookup need none.
- Two pages must be read before the drive-time adapter is written. The seam and the estimate mean nothing else waits on them.
- The tile host can tell roughly which area the owner looks at. That is true of any hosted map, and the other choice, hosting the tiles, needs a storage subscription.
- OpenFreeMap may end without notice. The swap is one setting.
- The `AGENTS.md` Stack line and `docs/ARCHITECTURE.md` now name these services.

## Alternatives considered

**FOSSGIS's public routing server.** It needs no key and no account. Its rules are one request a second at most, no heavy use and a valid User-Agent ([about the server](https://routing.openstreetmap.de/about.html)), and how many pairs one request may hold is not stated. It is the first alternative if openrouteservice can't be used, behind the same seam.

**One reachable-area shape for each start point and time.** openrouteservice's own limit for such a shape by car is one hour ([hosted API restrictions](https://giscience.github.io/openrouteservice/hosted-api-restrictions)), a band of 5 to 10 minutes either way needs two shapes for every time asked, and the database would have to test points against shapes. A stored number for each spot is simpler and exact.

**A call for the short list on every ask.** It keeps nothing, and it makes every ask depend on the service and spend quota. It is the way the table is used if results may not be stored.

**The routing project's own demo server.** Its policy forbids heavy use ([API usage policy](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy)), and timing every parking spot is heavy.

**Other free routing plans.** The ones looked at either cap a request at a handful of locations or leave the matrix out of the free plan, so none can time thousands of spots.

**Nominatim for address lookup.** It is the open map's own geocoder. Its policy asks that no personal data be sent to it ([usage policy](https://operations.osmfoundation.org/policies/nominatim/)), and a home address is exactly that. It also limits use to one request a second and forbids lookups as the user types.

**The open map's own tile server.** Its policy allows light use with credit and no fetching ahead ([tile usage policy](https://operations.osmfoundation.org/policies/tiles/)), and it offers no promise of service to apps. OpenFreeMap exists to be used by apps.

**Hosting the tiles.** A single file of tiles on object storage would hide the viewed area from everyone. The storage is a separate subscription, and it was not confirmed that it can be had with no card, so it stays an option for later behind the same setting.

**A paid maps platform.** The owner decided against it.
