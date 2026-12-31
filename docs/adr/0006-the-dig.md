# 0006. The dig: what the model does, how finds are checked, and the cap

- Status: Accepted (2026-12-30)
- Date: 2026-12-30
- Deciders: the owner, the lead

## Context

A dig is how the list gets the odd, little-known places that open data misses. ADR 0004 says why that matters: public-land data is mostly ordinary parks. A dig is also the only part of the app that costs money, and the only part that can make a place up.

The owner has decided four things, and this record does not reopen them:

- A dig runs only when the owner presses its button, for one ask.
- Nothing is scheduled.
- There is a hard cap of $20 a month, kept as a setting.
- An ordinary ask never calls a model.

The hard rules that bind it: every model call goes through one place that counts and caps it, and tests use a fake client (rule 3); what a dig finds is checked against map data before it is saved, and a find that can't be checked is dropped (rule 7).

Facts about the model provider's service were read on 2026-12-30 from the pages linked beside them, and none is from memory. Facts about Cloudflare are from the pages in ADR 0001 and the two linked in decision 9.

Three calls are the owner's, and this record fits any answer:

- "Decide: how an ask is made" decides what an ask holds. A dig takes the ask as it is and stores it as it was (decision 10).
- "Decide: the tags in v1" decides the kinds of place a dig is told to look for. They are sent as the tags' labels.
- "Decide: whether a dig answers in minutes or within the hour at half the price" is filed with this record (decision 9).

## Decision

### 1. The model and its research tools

- **The model is Claude Opus 5.6,** `claude-opus-5-6`, the provider's current default for work of this kind. Its id is the setting `ai.dig_model`.
- **It researches with two tools that run on the provider's side:** web search (`web_search_20260318`) and web fetch (`web_fetch_20260318`) ([web search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool), [web fetch tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool)). The Worker runs no search and reads no page itself.
- **Each tool has a ceiling in the request:** `max_uses` of `ai.dig_max_searches` (default 6) for search and `ai.dig_max_fetches` (default 6) for fetch, and `max_content_tokens` of 15,000 for each fetched page.
- **Sites that may not be read are blocked in the request.** `blocked_domains` holds every site whose terms ban automated reading or whose terms have not been read (ADR 0004). The list is the setting `ai.dig_blocked_domains`.
- **The answer has a fixed shape,** asked for with `output_config.format` and a JSON schema (decision 3) ([structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)).
- **Effort is set, not left to a default:** `output_config.effort` is `medium`, the setting `ai.dig_effort`. Thinking is left to the model, which is the only choice this model accepts. `max_tokens` is 16,000.
- **No fallback model.** The provider can pass a refused request to another model, and that model can cost more than this one. A cap can only be kept if the price of a call is known before it is made, so a refusal ends the dig as failed, and what was billed is counted.
- **The calls go through the provider's own TypeScript library,** used in one module only (decision 5).
- **What the provider keeps.** This model requires that requests be kept by the provider for 30 days ([data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)). So what a dig sends (decision 7) sits with the provider for that long.

### 2. What one dig costs

Prices, from [the price list](https://platform.claude.com/docs/en/about-claude/pricing), read 2026-12-30:

| What | Price |
| --- | --- |
| Claude Opus 5.6, input | $4 for a million tokens |
| Claude Opus 5.6, output (thinking included) | $20 for a million tokens |
| The same through the batch interface | $2 and $10 |
| Web search | $10 for 1,000 searches, and the results count as input tokens |
| Web fetch | No fee beyond the tokens of what it reads |

One dig, as an estimate:

| | Answer in minutes | Through the batch interface |
| --- | --- | --- |
| 6 searches | $0.06 | $0.06 |
| About 150,000 input tokens (the results and pages it reads) | $0.60 | $0.30 |
| About 12,000 output tokens | $0.24 | $0.12 |
| **One dig** | **about $0.90** | **about $0.48** |
| **Digs the $20 cap allows,** with the reserve of decision 5 | **about 20 a month** | **about 38 a month** |

- **This is an estimate, and the input figure is the unsure one.** A search-and-read loop goes back over what it has gathered, and how much that adds is measured, not assumed.
- O7 replaces the estimate with the real average of the first digs, read from the ledger, and sets the reserve to at least twice the dearest dig seen.
- The prices live in the setting `ai.prices`, with the date they were read. A model with no price there can't be called.
- For scale, the same list has Claude Sonnet 5.6 at $2 and $10, and Claude Haiku 5.5 at $0.10 and $0.50 for short prompts. Changing the model is the owner's choice, by the setting.

### 3. What the model returns

One JSON object, `{"finds": [...]}`, with at most `ai.dig_max_finds` finds (default 8). Each find:

| Field | What it holds |
| --- | --- |
| `name` | What the place is called |
| `what_is_there` | A line or two, in the model's own words |
| `kind` | One of the kinds of place the request asked for |
| `lat`, `lon` | Where it is |
| `parking` | The parking the model claims, or nothing: `lat`, `lon`, `kind` (`lot`, `street`, `pull-off` or `unknown`), `note`, and `page`, the address of the page that says so |
| `access_claim` | `walkable`, `view-only`, `private` or `unknown` |
| `access_page`, `access_note` | The page that says so, and a line in the model's own words on what it says |
| `dogs_claim` | `allowed`, `banned` or `unknown` |
| `dogs_page` | The page that says so |
| `pages` | One to five pages it read for this find, each a `url` and a `title` |

- The JSON is read from the last text block of the response, since the tools' own blocks come before it.
- The Worker checks the object again with zod. Limits a schema can't state, such as the length of a line and the number of pages, are checked there.
- The stop reason is read first. `end_turn` goes on to the checks. `pause_turn` means the provider paused a long turn, and the same conversation is sent back to continue. `max_tokens`, `refusal` and `schema_enforcement_failed` end the dig as failed. Whatever was billed is counted in every case.

### 4. The checks before a find is saved

A find is a claim. Each check below is done by code against map data, in this order, with the recipe of ADR 0004 for one place and the drive time of ADR 0005.

| # | Check | If it fails |
| --- | --- | --- |
| 1 | **Shape.** The find passes the schema | Dropped: `bad-shape` |
| 2 | **Evidence.** At least one of its `pages` was really read: its address is among those the search and fetch tools returned in this dig | Dropped: `no-evidence` |
| 3 | **Location.** The point is inside the region that was sent and inside a state that is on, and the map has, within 300 m, a feature whose name matches the find's or whose kind is the kind claimed | Dropped: `no-location` |
| 4 | **Range.** The drive from the ask's start point is no longer than `ask.max_drive_min` | Dropped: `out-of-range` |
| 5 | **Not already known.** No place in the list is the same place by ADR 0004's rules, retired places included | Marked `known`. If the known place is not retired, the pages are added to its sources |
| 6 | **Parking.** A usable spot by ADR 0004's recipe, from mapped parking. Else the spot the find claims, when its `page` was really read, the point is beside a public road or on a mapped lot, it is not on a motorway or trunk road, and it passes the same reach rule | Saved as a candidate with no usable spot |
| 7 | **Access.** Worked out from public land and the map, by ADR 0004. The find's claim can only make it more cautious: a claim of `private` or `view-only` with a page that was read is taken, and a claim of `walkable` changes nothing | `unknown` leaves it a candidate. `private` saves it as retired, so nothing brings it back |
| 8 | **Dogs.** Worked out from the kind of land and the map. The find's claim can make it `banned`, never `allowed` | |
| 9 | **Walk size.** Measured from mapped paths | |

What becomes of a find:

- **Checked.** It passes all nine, so it meets the check of ADR 0003. It is saved with the source `dig`, a `checks` row for each fact, and its pages as evidence.
- **Candidate.** It passes 1 to 5 and lacks parking or a known access. It is saved as a candidate and can't be picked. The owner can settle what it lacks.
- **Known.** Nothing new is saved.
- **Dropped.** It is never saved as a place and never shown on the map or as a pick (hard rule 7).

A find inside `ask.max_drive_min` and outside this ask's own band is kept like any other. It cost money to find, and it will fit another ask.

**What the owner sees.** When the dig ends, its screen shows how many finds were checked, how many are candidates and what each lacks, how many were already known, and how many were dropped. A dropped find is one line: its name, the reason, and links to its pages. The owner can read the page and add the place by hand, with the source `owner`. If any checked find fits the ask, the ask is answered again with it.

### 5. The one model module, the ledger and the cap

- **One module makes every model call.** It is the only code that imports the provider's library and the only code that reads the key. A test proves both, and proves that the ask's code never imports it.
- **Every request is written down before it is sent and settled after.** The table is `ai_ledger`:

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | TEXT, primary key | |
| `dig_id` | TEXT, not null | |
| `month` | TEXT, not null | The calendar month in UTC, as `YYYY-MM` |
| `model` | TEXT, not null | |
| `mode` | TEXT, not null | `direct` or `batch` |
| `state` | TEXT, not null | `pending` or `settled` |
| `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens` | INTEGER | From the response's usage |
| `web_searches` | INTEGER | From the response's usage |
| `cost_micro_usd` | INTEGER, not null | Millionths of a dollar. While `pending`, the reserve. Once `settled`, the real cost, rounded up |
| `request_id` | TEXT | The provider's id for the request |
| `called_at`, `settled_at` | TEXT | |

The rules, each one a test with the fake client:

1. **The cap is `ai.monthly_cap_usd`.** The migration that makes the ledger sets it to 20. If it is missing, unreadable or not above zero, every dig is refused.
2. **Spent this month** is the sum of `cost_micro_usd` over the rows of the current UTC month, pending rows included. A new month starts at zero and nothing carries over.
3. **A dig starts only when** `spent + ai.dig_reserve_usd <= ai.monthly_cap_usd`. The reserve starts at 2.00. A refused dig makes no call, and its row in `digs` says `refused` with the reason `cap`.
4. **Before each request** the same test is made again and a `pending` row of the reserve is written. After the response the row becomes `settled` with the cost worked out from the response's usage and `ai.prices`.
5. **A pending row that is never settled keeps counting at the reserve.** A lost response can only make the ledger read high, never low.
6. **A model with no price in `ai.prices` is never called.**
7. **One dig at a time.** A second press while one is running is refused as `busy`.
8. **The button shows what is left:** the cap less the spend, in dollars, and about how many digs that is at the average cost of the digs so far.

- **No route in the API changes an `ai.` setting.** The cap, the reserve, the model and the prices change only by a command that the owner runs on their own machine. No code raises the cap, and nothing goes round the module (hard rule 3).
- **A second lock at the provider.** The key belongs to a workspace made for this app alone, and the owner sets that workspace's monthly spend limit to $20 ([workspaces](https://platform.claude.com/docs/en/manage-claude/workspaces)). If the ledger were ever wrong, the provider stops at the same figure.
- **Tests use a fake client** that returns a set answer, its usage and the addresses its tools "read". No test reaches the provider.

### 6. The key

The key is a Worker secret that the owner places (ADR 0002). It is never in git, a log, a web address or the browser. The browser never talks to the provider. Development uses the fake client unless the owner has put a key in the local file that git ignores.

### 7. What a dig sends out

- **The rough region.** A box around the ask's reach: the start point, out to `(minutes + ask.flex_accept_min) × 1.2 km` each way, with every edge then pushed outward to the next multiple of `ai.dig_region_grid_deg` (default 0.5 of a degree, tens of kilometres). The start point is not at the box's centre. With the box go the names of the states it touches that are on.
- **What is wanted:** the kinds of place as tag labels, the walk length, whether isolated is on, and fixed instructions (find odd places that are legal to walk, give the parking, cite the pages).
- **Never:** Home's address or coordinates, any start point, a place from the list, a walk, a card, a note or the taste. The search tool's own location hint is not sent.
- A test proves that a request built from a fixture ask holds no coordinate of the start point and no place name from the list.

Places already in the list are not sent, so a dig may find one again. Check 5 catches it, at the cost of a wasted find, and the list stays private.

### 8. What is logged

- **In the Worker's log:** the dig's id, the step, counts (searches, fetches, finds by outcome), token counts, the cost, how long it took, the provider's request id and any error code.
- **Never in a log:** the request, the region, a page's text, a page's address, a place's name or anything about Home.
- **In the database,** behind the sign-in: the dig, its finds and the addresses of the pages. No page text is stored anywhere. A line of evidence is the model's own words, never a copied passage.

### 9. Time, and how the screen waits

A dig can outlast a request, and the owner may lock the phone. So a dig is a job, not a request.

- **The press** writes a row in `digs` and starts one instance of a Cloudflare Workflow, then returns the dig's id. The Workflow runs the steps on its own: build the request, call the model, check each find, save.
- **Why a Workflow.** On the free plan a step may wait on a call for as long as it takes, and waiting uses none of its 10 ms of CPU; an instance may have 1,024 steps; and a finished instance's state is kept 3 days ([Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/), [Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/), read 2026-12-30). Everything worth keeping is written to the database as each step ends.
- **The screen** asks for the dig's row every 5 seconds while it is open, and shows the step it is on. The owner can leave. The next time the app opens, it shows the last dig's result.
- **Nothing schedules a dig.** The Worker's config has no scheduled job, and a test proves it. Only the dig's route starts the Workflow.
- **The model step is never retried by itself.** A retry is a second bill. A failed call ends the dig, and the owner may press again.

**Two ways to call the model, behind the same module:**

- **Direct:** the request is sent and answered while the step waits, and a paused turn is continued. The owner has finds in a few minutes. A dig not finished in `ai.dig_timeout_min` (default 15) is marked failed, and anything billed for it is still settled.
- **Batch:** the request is handed to the provider's batch interface at half the token price. The step sleeps and looks again, every minute for half an hour and then every ten minutes. The answer usually comes within the hour and may take up to a day.

Which one a dig uses is the setting `ai.dig_mode`, and it is the owner's call: "Decide: whether a dig answers in minutes or within the hour at half the price". O7's first task settles what is not known from the docs: it runs one dig each way on the free plan with the invented region's ask and records the CPU of each step, the size of the response, the time and the cost. If only one way fits the free plan, that way is built and the draft is closed with the reason.

### 10. `digs` and `dig_finds`

`digs`: `id` TEXT primary key, `ask_json` TEXT not null (the ask as it was), `region_json` TEXT not null (the box that was sent), `status` TEXT not null (`queued`, `running`, `checking`, `done`, `failed` or `refused`), `fail_reason` TEXT, `mode` TEXT not null, `model` TEXT not null, `searches` INTEGER, `fetches` INTEGER, `cost_micro_usd` INTEGER, `created_at` TEXT not null, `started_at` TEXT, `finished_at` TEXT.

`dig_finds`: `id` TEXT primary key, `dig_id` TEXT not null, `name` TEXT not null, `what_is_there` TEXT, `lat` REAL, `lon` REAL, `claims_json` TEXT (the parking, access and dogs it claimed), `pages_json` TEXT not null, `outcome` TEXT not null (`checked`, `candidate`, `known` or `dropped`), `reason` TEXT, `place_id` TEXT (the place saved or matched), `created_at` TEXT not null.

`ask_json` is text because the shape of an ask waits on "Decide: how an ask is made". The conventions are ADR 0003's.

## Consequences

- O7 can be built and tested with a fake client before a cent is spent: the checks, the ledger and the refusal at the cap are all rules with test cases.
- The cap holds three ways: the ledger refuses first, a lost response counts high, and the provider's own limit stops at the same figure.
- A dig can waste a find on a place already in the list, because the list is never sent. That is the price of keeping it private.
- A model's word never makes a place walkable or dog-friendly. Some real finds will sit as candidates until the owner settles them, and none will send the owner onto private land.
- Three things are the owner's before the button works: placing the key, setting the workspace's limit, and answering the draft on speed.
- What a dig sends is kept by the provider for 30 days. It is a box tens of kilometres across and a list of kinds of place.
- The estimate of $0.90 may be wrong by a wide margin until the first digs are measured. The reserve and the provider's limit are what make that safe.

## Alternatives considered

**A cheaper model.** The same price list has models at half and at a fortieth of the token price. A dig's worth is in judging thin, conflicting pages about obscure places, and a wrong find costs a check and the owner's trust. The model is a setting, so the owner can change it once real digs show what is needed.

**Letting the provider fall back to another model on a refusal.** It keeps a dig alive in a rare case. The other model can cost more, and the cap needs the price before the call.

**Running the search in the Worker** with a search service and the model only reading. It needs a second paid service or a scraper, and the provider's tools already search, read and cite inside one request.

**An agent service that runs the whole loop.** A dig is one request with two tools and a fixed answer. There is no loop for a service to run.

**Sending the places already known,** so the model skips them. It would send the owner's list to the provider. A wasted find is cheaper than that.

**Trusting the model's claims** about parking, access and dogs. It is the one part of the app that can make things up, and the hard rules exist because of it.

**Holding the request open from the browser.** A locked phone drops it, and a Worker may go on for only 30 seconds after its request ends ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/), read 2026-12-30).

**A scheduled dig for new places each week.** The owner decided that nothing is scheduled.
