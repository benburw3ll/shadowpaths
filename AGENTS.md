# AGENTS.md - Shadowpaths

Guidance for AI coding agents (and humans) working in this repo. `CLAUDE.md` imports this file, so it loads into every Claude Code session and subagent; Codex reads it directly.

## Where things stand

Shadowpaths finds the owner and their dog somewhere new to walk: odd, abandoned, industrial, urban or wild places within a drive time the owner gives, each with a real place to park. It remembers every walk, picks only places the owner has not walked (a walked place may still show beside the picks, marked "you've already been"), and learns what the owner likes from a short card filled in after each walk. It is for one person, on their phone first and on a desktop too. `docs/` holds the architecture, the Roadmap and the decisions, `scripts/` holds the repo's guards, and `.github/` holds CI and the issue templates. The repo is public, so rule 1 below carries more weight here than anywhere.

**Built, as code:** the first pass, O2 to O8. One Worker serves the app and its API under `/api/v1/` to the owner alone, and the app opens with no signal. The owner can set Home, ask and get picks, log a walk with its card, go through the places they already knew, add to the place list and correct it, start a dig, and see and correct their taste. Commands load the seed, pull a state from the open data and deploy. Every outside service has a fake, and the tests run on the fakes and the invented places.

**Live since 2027-01-01:** the Worker is deployed with its hosted database, and the sign-in in front lets in only the owner: a stranger is sent to the sign-in page, and the owner reaches the app. The seed of places the owner already knew is loaded. States are on, and their first pulls have begun.

**Not real yet:**

- Home is not set, and the app is not on a phone.
- The place list is partly filled. A state's first load takes several days at `sources.rows_per_day`: a place costs 40 to 60 rows, so about a thousand go in a day, and the same `sources-pull` commands carry on each day until every source is in. Most of the seed's places still wait for a location, which the owner gives under Places.
- No drive time has come from the routing service. It needs a key that only the owner can make.
- No dig has reached a model. The monthly limit is set at the provider; the key is the owner's to make and place.

The owner's steps for each are in `docs/deploy.md` and the pages it links. When one is done, change its line here.

Design: `docs/ARCHITECTURE.md`. Decisions: `docs/adr/`.

**What's next** isn't kept in this file. The Roadmap in `docs/ARCHITECTURE.md` holds the aim, the outcomes with their status and the build order; the Shadowpaths Project and its milestones' issues are the work list ("Picking work" below). An outcome is done when the owner has used it, not when its PRs merged.

## Terms

Use these words everywhere: issues, PRs, docs, prompts and UI.

- **Place:** one spot worth walking or looking at. It has a name, a location, tags, an access status, a source and at least one parking spot.
- **Parking spot:** the pin where the car goes, with its kind (lot, street, pull-off). Any legal spot counts, and the kind is always shown.
- **Access:** whether the owner may be there. `walkable` is legal to walk, `view-only` is seen from a public road or sidewalk, `unknown` has not been checked, `private` is never suggested. A view-only place is never a pick; a rare standout may show as an extra.
- **Dogs:** whether dogs are allowed at a place: `allowed`, `banned` or `unknown`. A place that bans dogs is never a pick.
- **Tag:** a kind-of-place label the owner filters on (abandoned, quirky, nature, state park, industrial, urban and so on).
- **Isolated:** few or no people, and no narrow path where the owner gets stuck behind other walkers. Other dogs are not the concern.
- **Home:** the start point drive times are measured from. It lives in the private database, never in git.
- **Ask:** one request for a walk: the start point, a drive time with its flex of 5 to 10 minutes either way, a walk length, tags and isolated.
- **Pick:** one place answered to an ask, with the reason it was chosen. A pick is a place the owner has not walked. A suggestion is a place, its parking spot and what is there, never a drawn route.
- **Already been:** a walked place that fits an ask. It is never a pick, but may show beside the picks as a side option marked "you've already been". Nothing is hidden for a set time; only a place rated never again stays out.
- **Walk:** one logged visit to a place.
- **Card:** the short form filled in after every walk: a rating (loved, fine, never again), four tick-boxes (parking, people, access problem, would come back) and a note.
- **Dig:** the AI research run the owner starts with a button. It looks for new places for one ask, checks them and saves the ones that pass. Nothing runs it on a schedule.
- **Source:** where a place came from: an open data set, a dig, the one-time seed of places the owner already knew, or typed in by the owner.
- **Taste:** what the app has learned the owner likes, shown on a page the owner can correct.

## Hard rules

1. **Nothing personal enters git.** No names, accounts, addresses, health, money, photos, tokens or keys; no Windows user folder and no hard-coded time zone in code. `pnpm check` runs `scripts/check-personal.mjs` (the owner's name, a user folder, a time zone, and real place names when the list of place terms is on the machine) and `scripts/check-fixtures.mjs` (every coordinate written in the repo sits inside Sample County's box); the pre-commit hook refuses `data/`, `secrets/`, `.env*`, `.dev.vars`, `.wrangler/`, key files, database files, SQL outside `migrations/`, track files, secret-shaped strings and real place names, and the commit-msg hook refuses a real place name in the message. Tests use synthetic data only. Issues and PRs say "the owner".
2. **Never commit straight to `main`.** No force pushes, never skip hooks (`--no-verify`). Every change lands through a PR whose `pnpm check` check passed.
3. **AI with a budget.** Every model call goes through one place that counts and caps it; tests use a fake client. The dig is the only feature that calls a model, and it stops at the monthly cap in settings (the owner set $20). Never raise a cap or add a path around it without the owner's OK. `docs/adr/0006-the-dig.md` has the ledger's rules; no route in the API changes an `ai.` setting.
4. **The owner's places stay out of git.** Home, the walks, the taste and the place list itself live only in the hosted database behind the owner's sign-in; the last picks are also kept on the owner's own device. The seed list, any export and the list of real place names the hooks read live in a private folder on the owner's machine, outside every checkout, and no tracked file holds its path. The repo is public: fixtures, screenshots, issues and docs use the one invented region (Sample County, in open ocean) and no coordinates outside its box. Code may name a state (a data source for that state's parks, say); nothing finer than a state, so no county, town or real place. `docs/adr/0002-public-repo-and-private-data.md` has both lists and the home of each private thing.
5. **No pick without a parking spot, a known access and dogs allowed.** A place with no parking spot, with access `unknown`, `view-only` or `private`, or with dogs `banned`, is never a pick. Dogs `unknown` is shown as unknown. A parking spot counts only when a person can walk from it to the place: one that is merely near, across a river, a highway or a rail line, does not. The query that builds picks enforces it with the one predicate in `docs/adr/0003-place-model.md`, and a test proves it.
6. **Private land is never shown as walkable.** A view-only place shows only as a rare standout extra, marked "look from the road". A place found posted or fenced becomes `private` and stays out for good.
7. **Nothing invented.** Every place keeps its source and the date it was last checked. What a dig finds is checked against map data (the location resolves, the parking spot exists) before it is saved, and a find that can't be checked is dropped, never shown.
8. **CI never runs on the owner's machine.** The repo is public, so `CI_RUNNER` stays unset and jobs run on GitHub's runners.

## Built for one

The app is for one owner. There are no user accounts and no tenants: it is hosted on the owner's own account behind a sign-in that lets in only the owner. What still holds, so a later change is packaging and not a rewrite: nothing personal in code (it lives in settings, secrets or a data home outside the repo), every outside account is a connection set up with one command, an empty data home starts healthy, and contracts are versioned.

## Workflow

- **Picking work:** planning lives in the Shadowpaths Project. Take work only from issues in a milestone, in Build order (the order of the Roadmap's tables, which follows the Milestones board). An issue labelled `milestone card` is never work: no one picks, counts or builds it. Draft items are ideas not yet approved, and items whose Status asks for the owner wait on the owner: neither is work. Each issue says why, what exists today, the scope, what's done and what it depends on. File new work with the templates in `.github/ISSUE_TEMPLATE/`, in the milestone it belongs to, with the labels `area: *`, `adr`, `security`, `later` or `parked`; bugs use the bug template and the `bug` label. The user-level `scribe` skill files and places an issue in one step and audits the Project; it reads the board's numbers from `.claude/board.json`.
- **Every new issue goes into the Project** with Area, Version and Agent set (Build order and Status too when known). The Version follows the milestone title and the labels: no suffix is v1, `(v1.1)` is v1.1, `(later)` or `(parked)` is Later; the labels `later` (v1.1) and `parked` (Later) push an issue later, never earlier.
- **The Milestones board:** the Project's Milestones view shows each open milestone as one card in its lane (the Lane field: Everyday is v1 and the findings, Advanced is v1.1, then Later and Done). A card is an issue labelled `milestone card`, titled like its milestone, with that milestone's issues as its sub-issues; one more card, "Findings · bugs found in use", holds the open bugs with no milestone. The scribe's `milestone-cards.mjs --apply` keeps the cards in step after filing, and `.github/workflows/milestone-cards.yml` moves an issue under its new card within a minute when its milestone changes. The owner's order wins: `board-order.mjs --apply` carries the cards' order into Build order, and no one moves a card to match a doc.

<!-- project-fields:start -->
  The Project: <https://github.com/users/benburw3ll/projects/7>. Add each issue to it, then set each field from the table below (`gh project field-list 7 --owner benburw3ll --format json` re-reads the ids):

  ```sh
  gh project item-add 7 --owner benburw3ll --url <issue url> --format json --jq .id   # prints the item id
  gh project item-edit --project-id PVT_kwHOBKmb4s4Bxscn --id <item id> --field-id <field id> --single-select-option-id <option id>
  gh project item-edit --project-id PVT_kwHOBKmb4s4Bxscn --id <item id> --field-id PVTF_lAHOBKmb4s4BxscnzhvjbUg --number <n>   # Build order
  ```

  | Field | Field id | Options (option id) |
  | --- | --- | --- |
  | Area | `PVTSSF_lAHOBKmb4s4BxscnzhvjbTc` | Design `066de5dc`, Security `ad28dc80`, Places `71520311`, Sources `40ce52aa`, Ask `a2a883f9`, Log `6dfb3eee`, Taste `d4dcb2ae`, App `2e80556c`, CI and tooling `52b13a55`, Docs and decisions `e40ff4ea` |
  | Version | `PVTSSF_lAHOBKmb4s4BxscnzhvjbUY` | v1 `324efe87`, v1.1 `b55eeeca`, Later `af437db3` |
  | Agent | `PVTSSF_lAHOBKmb4s4BxscnzhvjbUc` | Claude `99d92441`, Codex `12fef372` |
  | Status | `PVTSSF_lAHOBKmb4s4BxscnzhvjbSs` | Todo `62b6a4fd`, In Progress `83ff476a`, Done `cf7740ef`, Needs Benny `a012ca54` |
  | Build order (`--number`) | `PVTF_lAHOBKmb4s4BxscnzhvjbUg` | The outcome's place in the Roadmap: O1 = 1, O2 = 2, O3 = 3, O4 = 4, O5 = 5, O6 = 6, O7 = 7, O8 = 8, O9 = 9, O10 = 10, O11 = 11 |
<!-- project-fields:end -->

- **One PR per batch, not per issue.** A batch is every ready issue of one outcome that one builder can carry. One commit per issue, its message ending with `Refs #<n>`; the PR body has a `Closes #<n>` line for each issue it finishes. Docs, chores and the review's fixes ride along in the batch's PR.
- **One branch per batch.** When other sessions may be active, work in your own git worktree (in Claude Code: `EnterWorktree`, under `.claude/worktrees/`). Never switch branches in the main checkout while another session may be using it.
- **PR titles** use Conventional Commits: `type(scope): summary` (the commit-msg hook checks commits the same way).
- **Merging:** open the PR, wait until the `pnpm check` check-run on the head commit is `success` (`gh api repos/benburw3ll/shadowpaths/commits/<sha>/check-runs --jq '.check_runs[] | select(.name == "pnpm check") | .conclusion'`), then `gh pr merge <n> --squash --delete-branch`. `bash ~/.claude/skills/automatic-worker-lib/scripts/merge-green.sh <n>` does both over REST: start it in the background and keep working. Once merged, in the main checkout, `git switch main; git pull --ff-only`.
- **GitHub reads over REST** (`gh api repos/...`). `gh pr view`, `gh pr list` and `gh pr checks` use GraphQL and hit the rate limit.
- **Before opening a PR:** `pnpm check`; `git status`, and `git diff --cached --name-only` lists nothing under `data/` or `secrets/`.
- **Significant decisions get an ADR** in `docs/adr/` (copy `0000-template.md`). To change an accepted decision, write a new ADR that supersedes it. The ADR issue template is `.github/ISSUE_TEMPLATE/adr.md`.

## Platform

- **Setup:** Node 26.13.0 (`.node-version`) and pnpm 12 (`npm i -g pnpm@12`). `pnpm install` at the repo root also installs the git hooks.
- **Gate:** `pnpm check` runs the personal-values check, the coordinate check, `typecheck`, `lint`, `test` (the `node --test` suites of `scripts/`, then Vitest), `build`, `test:built` (the built Worker, run as it would be deployed) and the browser tests. A new machine first runs `pnpm exec playwright install chromium`. It must pass before every PR, and CI's `pnpm check` job is the merge gate.
- **Commands:** `pnpm dev` serves the app and its API at 127.0.0.1:5210 (a strict port: a second server fails and says so) with local state in `.dev-home/`, migrated first; `SP_DEV_PORT` names another port for a second checkout and `SP_DEV_HOME` another folder. `pnpm sp dev-seed` fills the local database with the invented places (`--home` sets the invented Home too), `pnpm sp dev-reset` throws the local state in `.dev-home/` away, and `pnpm db:migrate:local` applies the migrations alone. `pnpm build` writes the Worker and its static files to `dist/`. `pnpm typecheck`, `pnpm lint`, `pnpm test`. `pnpm test:browser` builds and runs the browser tests, and `pnpm shots` runs them and writes each screen's `__screenshots__/`. `pnpm sp` lists the commands for the owner's machine, and `pnpm sp <name>` runs `cli/commands/<name>.ts` (`node cli/index.ts <name>` where pnpm is not on the path).
- **Going live:** `docs/deploy.md` has the owner's steps and the way back. `pnpm run deploy` (plain `pnpm deploy` is a command of pnpm's own) runs the gate, applies the hosted migrations, deploys the Worker and checks that a stranger is turned away; `pnpm sp cloud-setup` makes the hosted database and places the sign-in's values; `pnpm sp secret <NAME>` places one secret; `pnpm sp export` seals a copy of the hosted database into the private folder, and `pnpm sp restore-local <file>` proves that it opens.
- **Filling the place list:** three commands. What they read stays outside every checkout.
  - `pnpm sp seed-load <path>` loads the places already known from a private file (`docs/seed-format.md`). It needs `--local` (this checkout's database, for invented places only) or `--remote` (the hosted one) and does nothing without one; `--dry-run` only counts.
  - `pnpm sp seed-terms <path>` adds the seed's names to the private list of place names the hooks refuse. It touches no database.
  - `pnpm sp sources-pull <osm|padus|wikidata|nrhp> <state>` loads one state from one source into the local database, or the hosted one with `--remote`: `osm` is the open map, `padus` public land, `wikidata` notable places and `nrhp` the register of historic places. The state must be on in Settings. Its files (a state's map is a few hundred MB) stay in the private folder, and `--fresh` fetches them again. It stops for the day at `sources.rows_per_day` rows, and the same command carries on after midnight UTC.
- **The dig's setup:** `docs/dig-setup.md` has the owner's steps. `pnpm sp dig-setup --remote` places the model provider's key and records the monthly limit set there. `pnpm sp ai-set <ai.key> <value>` changes one `ai.` setting in the local database, or in the live app with `--remote`, and with no key it lists them. No route in the API can change one (hard rule 3).
- **Commands and the owner's data:** the commands above can reach the owner's account and data, so a test never does: it uses `cli/lib/fake-io.ts` and `cli/lib/fake-checkout.ts`. A command that works on the hosted database uses `openDatabase(io, { remote: true })` in `cli/lib/d1.ts`, one that reads or writes a private file finds it through `cli/lib/private-dir.ts`, and one that needs a secret asks for it with `io.ask`, never as an argument.
- **Layout:** one package at the root.
  - `src/worker/`: the Worker. `index.ts` is the entry, `app.ts` the one Hono chain every request goes through, `features/<name>/routes.ts` a feature's API (mounted at `/api/v1/<name>`), `lib/` errors, settings and logging, `env.ts` the bindings and the secrets' names.
    - `auth/`: the owner check, the chain's first step.
    - `core/`: the place rules. `pickable.ts` alone decides what can be picked, `places.ts` holds every move a place can make and every fact set on it, `duplicates.ts` says when two are one place, and `writes.ts` turns rows into statements that run in one batch.
    - `db/`: `schema/` the tables, `client.ts` Drizzle on the database, `seeded.ts` the rows the first migration puts in.
    - `seams/<name>/`: one outside service with its fake. They are `address-lookup` (an address looked up, and the places and addresses offered as one is typed), `drive-time`, `land-data` (public land), `map-data` (what the open map holds around a place) and `map-style` (the map on the screen). `real.ts` says when a service is called for real.
    - `features/digs/model/`: the one door to a model, with the ledger and the cap. `features/digs/workflow.ts` is the Cloudflare Workflow a dig runs in.
  - `src/app/`: the React app. `main.tsx`, `router.tsx`, `nav.ts` (the five tabs), `feature.ts` (what a feature hands the shell), `shell/`, `ui/` (the design system), `lib/api.ts` (the typed fetch), `lib/offline.ts` (the last picks and the chosen one, kept on the device), `sw/` (the service worker, for opening with no signal), `features/<name>/` a feature's screens, its `copy.ts` and its `__screenshots__/`. Screens use only the parts in `src/app/ui/`, shown at `/gallery`.
  - `src/shared/`: what both halves use. `features.ts` (the eleven names), `map-search.ts` (what the map's search is asked and how its answer is read), `contracts/<name>.ts` (the zod shapes of a feature's API; `core.ts` has the ones every feature shares), `settings/` (every setting with its default, one file per area), `ids.ts`.
  - `cli/`: commands for the owner's machine, run by Node as they are. `commands/` has one file each, `sources/` what a pull reads and how, `seed/` the seed file, `lib/` what they share.
  - `migrations/`: numbered SQL, written by `pnpm db:generate` from `src/worker/db/schema/` and read before it is committed.
  - `fixtures/`: `sample-county/` is the invented places; `check/`, `digs/`, `sources/` and `seed/` are invented answers and files for those features.
  - `public/`: the manifest and icons.
  - `tests/`: tests that cut across features. `browser/` starts the browser tests' servers and holds the shell's own, `built/` runs the built Worker as it would be deployed, `worker/` and `node/` belong to Vitest's projects of those names, and `setup/` is what those projects load first.
- **Adding to a feature** edits no shared file. The features are `start`, `settings`, `walks`, `seed`, `places`, `check`, `sources`, `drive`, `ask`, `digs` and `taste`, and both `features/index.ts` files already list all eleven. Fill in your feature's own `routes.ts`, `index.ts` (its `routes`, `settingsSections` and `links`), `copy.ts` and `contracts/<name>.ts`; a new command is a new file in `cli/commands/`. The app never imports the Worker's code, nor the Worker the app's: lint refuses it.
- **Code style that the tools rely on:** relative imports carry their `.ts` or `.tsx` extension, and only syntax that can be erased is used (no `enum`, no parameter properties), because Node runs the CLI and the shared code with no build step. Every error the API answers is `{ code, message }` (`src/worker/lib/errors.ts`: throw an `ApiError`). The Worker logs only through `logLine` (`src/worker/lib/log.ts`): ids, counts and times, never what the owner typed.
- **Tests** sit beside the code they test (`*.test.ts`); Vitest runs three projects: `worker` (in the Workers runtime), `app` (a browser-like page) and `node` (shared code, the CLI, fixtures, `tests/node/`). Every project loads `tests/setup/no-network.ts`: a call to any outside host fails, so hand in the fake behind the seam. A `worker` test file starts with a fresh, migrated database, and `tests/worker/db.ts` empties it or fills it with the invented places. `call()` in `tests/worker/app.ts` sends a request through the whole chain as the signed-in owner. A screen's browser test is `src/app/features/<name>/*.browser.ts`, run by Playwright at phone width (375) and desktop width; `tests/browser/harness.ts` says how to add one.
- **The fakes in `pnpm dev`:** every outside service answers from its fake, unless the git-ignored `.dev.vars` names it in `REAL_SERVICES`: a comma list of `map` (public land too), `address`, `drive` and `model`. The model also needs `MODEL_API_KEY` there. A build has no such switch and always calls the real services. A local dig is refused until `ai.provider_limit_usd` is set (`pnpm sp ai-set ai.provider_limit_usd 20`) and the invented state `zz` is on; the States list on the screen holds real states only, so send `{"value":["zz"]}` to `PUT /api/v1/settings/sources.states`.
- **Stack:** `docs/adr/0001-stack-and-hosting.md`: TypeScript, a React app rendered in the browser that installs to a phone's home screen, served with its API (`/api/v1/`) by one Cloudflare Worker on the free plan (Vite with Cloudflare's plugin, Hono, zod, Drizzle, Tailwind), one D1 database changed only by numbered SQL migrations, and Cloudflare Access in front with the Worker checking the Access token on every request. It is the toolchain of the owner's other hosted app, except that the screens render in the browser so the last picks read with no signal. The owner's machine deploys with one command; CI only checks. The map, drive times and address lookup use free and open services (the owner's call), each behind one seam with a fake, and tests never call a live service (`docs/adr/0005-drive-time-map-and-address-lookup.md`): drive times come from openrouteservice, worked out once for each start point and parking spot and stored, with a marked straight-line estimate when it is down; the map is MapLibre GL JS on OpenFreeMap tiles; a place or an address is found as it is typed, from Photon (the open map's search) with the U.S. Census geocoder beside it for house numbers, or given by a dropped pin (`docs/adr/0010-finding-a-place-as-it-is-typed.md`); the browser asks Photon itself, since its public server turns the Worker away, and a start point's address goes to the geocoder alone (`docs/adr/0011-the-device-asks-the-maps-search.md`); and the navigate button hands only the parking spot to the phone's own maps app. Checking one place asks an Overpass server for the open map around it and the public-land service (PAD-US) who owns the ground; a pull reads whole states from Geofabrik's extracts of OpenStreetMap, PAD-US, Wikidata and the National Register (`docs/adr/0004-sources.md`). A dig runs as a Cloudflare Workflow and is the only thing that calls a model, through the provider's own library (`docs/adr/0006-the-dig.md`). `docs/adr/0009-corrections-from-the-official-pages.md` has what those services turned out to need, and `docs/notes/drive-time-service.md` the drive-time service's quotas and terms. The addresses of the drive-time, map-style, map-search, map-data and public-land services are settings. `wrangler.jsonc` holds names and flags only: no account id, database id or host name (a test proves it). Cloudflare's Vite plugin is held on its 1.x line, the one that reads `wrangler.jsonc`.
- **Sign-in:** the owner check (`src/worker/auth/`) is the first step of the chain, and a request without the owner's Access token gets an empty 403 on every path, with no exception. A write that another site's page sent is refused after it (`Sec-Fetch-Site`). It reads three Worker secrets that the owner places: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `OWNER_EMAIL`. With any of them missing it refuses everyone. In `pnpm dev` there is no Access, so a fixed development identity stands in; `__DEV_IDENTITY__` in `vite.config.ts` keeps it out of every build, and `pnpm test:built` proves it.
- **Hooks** (`lefthook.yml`): pre-commit `scripts/guard-staged.mjs` (forbidden paths, secret-shaped strings, personal values, real place names, gitleaks when installed), commit-msg `scripts/check-commit-msg.mjs` (Conventional Commits, real place names), pre-push `scripts/guard-push.mjs` (no push to `main`). If a hook blocks you, fix the cause.
- **Real place names** are matched against `place-terms.txt` in the private folder, which the scripts find with `git config --local shadowpaths.private-dir` (`docs/adr/0002-public-repo-and-private-data.md`, decision 5). A hit names the file, the line and the term's line number in the list, never the term. With no list, as on a fresh clone and in CI, each check says that place names are not being checked, and passes: only the owner's machine guards them.
- **Coordinates:** a latitude or longitude written in any tracked text file must fall inside the invented region's box (latitude 30 to 31, longitude -40 to -39). A number that is not a place carries the marker `box:allow` on its line, or `"box:allow": true` in its JSON object.
- **CI** (`.github/workflows/ci.yml`) runs on GitHub's runners. The repo variable `CI_RUNNER` stays unset (hard rule 8): a public repo's PRs must never run on the owner's machine.
- **Ports:** the dev server listens on 5210 (`.claude/launch.json`), a port no other repo of the owner's uses. Anything else binds a free port and writes it down; never hard-code one.

## The real machine

The owner's real data, installed apps, accounts and Claude setup are the owner's. A session changes none of them; it gives the owner the exact commands. Dev and test runs use a throwaway data home (a gitignored folder in the checkout).

## Verify a change

1. `pnpm check` (always).
2. **The app:** start it with the `shadowpaths-dev` configuration in `.claude/launch.json` (port 5210) and look at what changed.
3. **A screen that changed:** screenshots at phone width (375) and at desktop width, with invented places only.
4. **An empty database starts healthy:** a fresh database opens to the "set Home" screen with no errors.
5. **The owner's own use** is the last check: an outcome is done when they have used it.
