# 0001. The stack and where the app is hosted

- Status: Accepted (2026-12-30)
- Date: 2026-12-30
- Deciders: the owner, the lead

## Context

Nothing is built. `package.json` has `check`, `check:personal` and `test`, and no `dev` or `build`. `.claude/launch.json` already expects `pnpm dev` on port 5210.

The owner has decided three things, and this record does not reopen them:

- Shadowpaths is one web app that installs to a phone's home screen, built for the phone first and usable on a desktop.
- It is hosted on the owner's own Cloudflare account, the way their other hosted app is.
- Only the owner signs in. There are no accounts and no tenants ("Built for one" in `AGENTS.md`).

Three facts shape everything else:

- **The free plan is small in one place and roomy in the rest.** A Worker on the free plan gets 10 ms of CPU time for each request. The table in decision 12 has every limit that matters, with the page it came from.
- **A trailhead often has no signal.** The picks and the parking spot of the chosen one must still read there.
- **The repo is public.** A host name, an account id or a sign-in address in a tracked file is published for good (hard rule 1).

None of the six calls still open on the Project as drafts changes this record. Whatever the owner answers to "Decide: how an ask is made", "Decide: how many picks an ask returns", "Decide: where the app has to work", "Decide: how taste shows up", "Confirm: the build order after the app is live" and "Decide: the tags in v1", the stack below serves it.

## Decision

### The shape

1. **One language, one toolchain.** TypeScript in strict mode everywhere, Node from `.node-version`, pnpm, React, and Vite with Cloudflare's Vite plugin, which runs the Worker's code in the local Workers runtime during development ([Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/), read 2026-12-30). These are the tools the owner's other hosted app uses, so both apps share one set of habits.
2. **One Worker serves everything.** The screens are a React app rendered in the browser. Vite builds it to static files, and the Worker serves those files as its static assets. The API is the same Worker, under `/api/v1/`. There is one deployable and one origin. No page is rendered on the server.
3. **Every request runs the Worker first.** The assets are configured with `run_worker_first` set to `true` and `not_found_handling` set to `"single-page-application"` ([Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/), read 2026-12-30), so the owner check in decision 5 runs before any file or any API route is served. This costs requests that would otherwise be free: a static file served straight from the asset store is not counted, and one that goes through the Worker is ([static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), read 2026-12-30). One person's use is far below the daily limit, so the simpler rule wins.
4. **Inside the Worker:** one small router (Hono), with the owner check as the first step of the one chain every route goes through. Request and response bodies are validated at the edge of the API with zod. Tables are declared in TypeScript with Drizzle, and queries go through it or through plain SQL where the predicate of ADR 0003 has to be read as written. Styles use Tailwind. The API path carries its version (`/api/v1/`), and a change that breaks a client is a new version.

### Sign-in

5. **Two locks, and either alone keeps the app closed.**
   - **Cloudflare Access in front.** One Access application covers the app's host name, with one Allow policy that names the owner's sign-in and nobody else. Access is on Cloudflare's free Zero Trust plan, which is $0 for up to 50 users ([Zero Trust plans](https://www.cloudflare.com/plans/zero-trust-services/), read 2026-12-30).
   - **The Worker checks every request.** It reads the `Cf-Access-Jwt-Assertion` header and verifies the token with `jose`: the signature against the team's published keys, that `aud` holds the application's audience tag, that `iss` is the team's domain, that the token is inside its `nbf` and `exp` times, and that the email in it is the owner's sign-in address ([validating the Access token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/), read 2026-12-30). A request with no token, or one that fails any of those, gets a 403 with no detail. No route is exempt: not a health route, not the manifest, not an icon.
6. **No second door.** The Worker's config sets `preview_urls` to `false`. Version URLs are public when they are on, and they are on by default when the `workers.dev` host is ([previews](https://developers.cloudflare.com/workers/configuration/previews/), read 2026-12-30). The app is served on the Worker's `workers.dev` host name, which costs nothing and needs no domain. A test proves that a request without a valid token gets a 403 on an asset path, an API path and an unknown path.
7. **The local sign-in exists only on the owner's machine.** In `pnpm dev` there is no Access, so the Worker accepts a fixed development identity. That branch is compiled out of the deployed build, and a test on the built Worker proves the build has no such branch.

### The database

8. **One D1 database,** bound as `DB`. D1 is SQLite, so types and SQL in the other records are SQLite's.
9. **Migrations are numbered SQL files in `migrations/`,** generated from the Drizzle table declarations and reviewed like code. They only go forward. A migration is tried in this order, and a step never runs before the one above it has passed:
   1. `pnpm db:migrate:local` applies it to the local database (`wrangler d1 migrations apply DB --local`, [Wrangler D1 commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/), read 2026-12-30).
   2. `pnpm check` runs the tests, which build a fresh local database from all migrations each time.
   3. The PR merges on a green gate.
   4. On the owner's machine, the deploy command notes the time (D1's Time Travel can restore the database to any minute of the last 7 days on the free plan, [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), read 2026-12-30), applies the migration to the hosted database (`--remote`), and only then deploys the Worker that needs it.
10. **A fresh database starts healthy.** After every migration has run on an empty database there are all the tables, the settings rows and tag rows that a record seeds by name (ADR 0006 seeds the cap, and ADR 0003 the tags the list starts with), and nothing else. The app opens to the "set Home" screen with no errors, and a test proves it (`AGENTS.md`, "Verify a change", step 4).
11. **Settings live in one table,** `settings`: `key` TEXT primary key, `value` TEXT holding JSON, `updated_at` TEXT. A setting with no row takes the default written in code beside its name. The one exception is `ai.monthly_cap_usd`, which has no default in code: without its row every dig is refused (ADR 0006). Keys are lower case with dots (`ask.flex_accept_min`). Nothing personal is ever a default.

### The free plan's limits

12. The app is built to fit the free plan, and nothing here needs a paid one. Every number was read on 2026-12-30.

| Limit on the free plan | Amount | What this app expects to use | Page |
| --- | --- | --- | --- |
| CPU time for one request | 10 ms | A few milliseconds: check the token, run a few indexed queries, return JSON. Heavy work (loading a source's data) runs on the owner's machine, never in a request (ADR 0004) | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Requests | 100,000 a day, reset at 00:00 UTC | A few hundred on a day the app is used, counting every file because of decision 3 | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Calls out from one request | 50 | One or two (a drive-time call, an address lookup) | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Memory | 128 MB | Far less: no large data is held in the Worker | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Scheduled jobs (Cron Triggers) | 5 for the account | None. Nothing in Shadowpaths runs on a schedule | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Static files | 20,000 files in a version, 25 MiB each | A few dozen files | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Database size | 500 MB for one database, 5 GB for the account, 10 databases | One database of tens of megabytes: about 3 KB a place with its parking spots, sources and checks, so 20,000 places is about 60 MB | [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |
| Rows read | 5 million a day. A scan counts every row it passes, not the rows it returns | An ask reads a few thousand rows through indexes. Even an unindexed pass over 20,000 places could run 250 times a day | [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| Rows written | 100,000 a day. A write to an indexed column counts one more row for each index | A walk and its card write under 20 rows. The one heavy writer is the first load of a source, which counts its rows and stops for the day before the limit (ADR 0004) | [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| Queries in one request | 1,000 | Under 20 | [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |
| Going back in time | 7 days of Time Travel | The restore point before each hosted migration (decision 9) | [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |
| Sign-in | $0 for up to 50 users | One user | [Zero Trust plans](https://www.cloudflare.com/plans/zero-trust-services/) |

When a daily limit is passed, requests fail until 00:00 UTC: the Worker's with an error page, the database's with an error on each query ([D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), read 2026-12-30). The app shows that plainly ("today's free limit is used up") and never retries in a loop. The one piece of work that outlasts a request is a dig, and ADR 0006 decides how it runs.

### Install to the phone

13. **The app installs from the browser.** It ships a web app manifest (the name, `display` set to `standalone`, a start address of `/`, icons at 192 and 512 pixels and a maskable one) and the icon Apple devices use. A service worker, generated at build time, keeps the app's own files on the device. Because Access sits in front, the manifest link asks the browser to send the sign-in cookie with it (`crossorigin="use-credentials"`), and O2's first install on a real phone is the proof that it works.
14. **What reads with no signal:**
    - the app opens;
    - the picks of the last answered ask, each with what is there, its parking spot (the pin, the kind, the note) and its navigate link;
    - the pick the owner chose, which stays until another is chosen.

    These are kept in the browser's own store on the owner's device (IndexedDB), and they are the only copy of the owner's data outside the database (ADR 0002 lists it). Map pictures are not promised with no signal: the tile source's terms rule out fetching an area ahead (ADR 0005), so the parking spot shows as a pin's coordinates and a link that the phone's own maps app opens.
15. **Writing with no signal is not promised here.** A card filled in at a trailhead waits for O3 to decide. Ids are made on the device (ADR 0003), so a queue can be added later without changing a table.

### Local development and deploying

16. **`pnpm dev` binds 127.0.0.1 on port 5210 and nothing else.** The port is strict: if it is taken, the command fails and says so. The local database lives in `.dev-home/`, which git ignores, and holds only the invented places of ADR 0002. Development never reaches the hosted database, and the outside services are fakes unless the owner has put a key in a local file that git ignores.
17. **The owner's machine deploys, and CI only checks.** One command (`pnpm deploy`) runs the gate, builds, applies the hosted migrations and deploys the Worker, using the owner's own Cloudflare login. CI holds no Cloudflare token and never deploys: the repo is public, and hard rule 8 keeps CI off the owner's machine.
18. **No deployment value is in a tracked file.** The tracked Worker config holds names, binding names and flags. The account id, the database id, the host name, the Access team's domain, the audience tag and the owner's sign-in address are not in it. The ids sit in the private folder on the owner's machine, outside the checkout, and the deploy command joins them to the config when it runs; the Access values and every key are Worker secrets that the owner places ([secrets](https://developers.cloudflare.com/workers/configuration/secrets/), read 2026-12-30). ADR 0002 carries the full rule.

## Consequences

- O2 can be built from this page: a Worker, a database, the sign-in, the manifest, `pnpm dev` and `pnpm deploy`. It also adds `.dev.vars` and `.wrangler/` to what git ignores and what the guard refuses (the issue filed from ADR 0002).
- Two apps share one set of tools, so a fix or a lesson in one carries to the other. They differ in one way on purpose: this one renders in the browser.
- Rendering in the browser makes the first load a little slower and leaves nothing for a search engine, and neither matters behind a sign-in for one person.
- Every request costs a Worker request and a token check. One person's use is far under the daily limit, and it buys a rule with no exceptions.
- The 10 ms limit means no heavy work in a request, ever. Loading a source's data and checking places in bulk are commands on the owner's machine (ADR 0004).
- Deploying needs the owner's machine. A change is live only after the owner's deploy, which fits "an outcome is done when the owner has used it".
- The owner's device holds the last picks. Losing the phone exposes those few places to whoever unlocks it, and nothing else.

## Alternatives considered

**The same stack exactly, pages rendered on the server in the Worker.** This is what the owner's other hosted app does. It loses on three counts. Reading with no signal needs the data and the screens on the device, so a browser-rendered shell has to exist anyway. Rendering HTML spends the 10 ms of CPU that the token check and the queries also need. And it adds a framework layer that this app has no use for. Everything else in that stack is kept.

**A static site in one place and a small Worker API in another.** It gives two things to deploy and two origins, so two Access applications and cross-origin rules between them. A Worker serves static files itself now, so the split buys nothing.

**A server-rendered framework on another host.** It leaves the owner's Cloudflare account, so the sign-in the owner already uses would have to be rebuilt, and the owner would have a second platform to watch. Free plans elsewhere bring their own limits. Nothing here needs more server than one Worker.

**Checking the token only on `/api/`.** The files of a public repo's build hold nothing private, so serving them unchecked would be safe and free. It loses because "every request is checked" is a rule that a test can prove in one line and a later route cannot forget.

**A custom domain.** It costs money each year and puts a host name where it can leak. The `workers.dev` host is free and is never written down.

**Deploying from CI.** It would put a Cloudflare token in a public repo's CI, for an app with one user who is at the machine anyway.

**Another store (a key-value store, or a database inside a Durable Object).** The place list is relational: places, parking spots, sources and walks are joined and filtered in every ask. D1 gives SQL, migrations, Time Travel and a local copy for tests.
