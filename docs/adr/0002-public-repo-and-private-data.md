# 0002. What the public repo may hold, and where private data lives

- Status: Accepted (2026-12-30)
- Date: 2026-12-30
- Deciders: the owner, the lead

## Context

The repo is public. What makes the app worth having is private: where the owner starts from, the places they walk and what they think of each. A slip can't be taken back, because a public history is copied by forks, caches and search engines the moment it is pushed.

The owner has decided four things, and this record does not reopen them:

- The repo is public.
- Code may name a state and nothing finer (hard rule 4).
- The list of places the owner already walked is a private file outside the repo, loaded once as a seed. Loading it is a development step, not a feature of the app.
- The app imports from no other app or service.

What guards exist today:

- `scripts/check-personal.mjs` runs in the gate. It finds the owner's name and Windows user folders (`scripts/lib/personal.mjs`), reading the name from a local file that git ignores.
- `scripts/guard-staged.mjs` is the pre-commit hook. `forbiddenPaths()` in `scripts/lib/guards.mjs` refuses `data/`, `secrets/`, `.dev-home/`, env files and key files, and `scanAddedLines()` finds secret-shaped strings.
- `.gitignore` ignores the same folders, and every image outside a `__screenshots__` folder.
- `.claude/scribe.md` has the rules for issue text.

None of them knows a real town from an invented one, and no data exists yet. The rules below have to be in place before any does.

One fact about the seed shapes several rules: most of its records are a name with no town and no coordinates, and a few are only a note. So a real place can show up in text as a bare name, with nothing around it that looks like a location.

None of the six calls still open on the Project as drafts changes this record. "Decide: where the app has to work" changes which states code names, and decision 1 allows any state.

## Decision

### The two lists

1. **What may be in git:**
   - code, tests, migrations and docs;
   - fixtures and screenshots made only from the invented region of decision 4, with screenshots only in a `__screenshots__` folder;
   - the name of a public data source and the state it covers: a state's name, its agency's name, the address of a statewide data set;
   - the names of kinds of place (tags) and of settings, with defaults that say nothing about the owner.
2. **What is never in git,** in a file, a commit message, a branch name or a screenshot:
   - Home, any start point, any address;
   - a real place finer than a state: a town, township, county, road, park, trail, business or place name, and any coordinates that are not in the invented region's box;
   - the seed file and anything taken from it;
   - walks, cards, notes and taste;
   - any row of the place list, even one that came from open data, because which places are in the list shows where the owner lives;
   - a dump, export or backup of the database, the local database, and a track or map file from a real walk;
   - a screenshot, recording or log of real data;
   - a deployment value: the account id, the database id, the host name, the Access team's domain, the audience tag, the owner's sign-in address;
   - a secret: a key, a token, a passphrase;
   - the list of place terms of decision 5;
   - an import built for any one app or service. The seed's loader reads one plain file format that this repo defines.

   The same two lists hold for issues, PR text, review comments and the Project, which are as public as the code.

### Where each private thing lives

3. Each private thing has one home, and one more place is named here: the **private folder**. It is a folder on the owner's machine, outside every checkout and worktree. No tracked file holds its path. Scripts find it with `git config --local shadowpaths.private-dir`, a value that lives in the repo's own `.git` folder, is shared by its worktrees and is never pushed.

| Private thing | Its home | Rule |
| --- | --- | --- |
| Home and other start points | The hosted database | Never in a log, a web address or an error message |
| The place list, parking spots, sources and checks | The hosted database | |
| Walks, cards, notes and taste | The hosted database | A note is never read by a model and never logged |
| Settings, among them which states are on | The hosted database | |
| The last picks, for reading with no signal | The browser's store on the owner's own device | Only the last ask's picks, which the next ask replaces, and the chosen pick, which stays until another is chosen (ADR 0001) |
| The seed file | The private folder | Its loader takes the path as an argument, has no default path, refuses a path inside a checkout, and prints counts, never a row |
| The list of place terms | The private folder, as `place-terms.txt` | Decision 5 |
| Exports and backups | The private folder, encrypted | Decision 7 |
| Deployment ids | The private folder, as `deploy.json` | Joined to the Worker's config when the deploy command runs (ADR 0001) |
| Secrets | Cloudflare's store of Worker secrets | Decision 8 |
| The local database for development | `.dev-home/` in the checkout, which git ignores | Holds the invented region only. It is never a copy of the hosted database, and no command makes it one |

### The invented region

4. **Every fixture, test, screenshot, doc and issue uses one invented region and no other place.**
   - It is **Sample County**, in the invented state with the key `zz`, so the code that turns a state's sources on can be tested without a real state.
   - It lies in open ocean, in the middle of the North Atlantic, where no land is and nobody lives: latitude 30.0000 to 31.0000, longitude -40.0000 to -39.0000. A coordinate in the box can't be mistaken for anywhere near the owner, and a test that reaches a live service by mistake gets nothing back and fails loudly.
   - Its fixed points are in the table. More may be added inside the box, named with the same kind of word: Sample, Example, Mock, Test, Demo, Fixture.

   | Name | What it is | `lat` | `lon` |
   | --- | --- | --- | --- |
   | Sampletown | A town, and the fixture Home ("1 Example Street, Sampletown") | 30.5000 | -39.5000 |
   | Mockford | A town | 30.6200 | -39.3100 |
   | Testbury | A town | 30.3400 | -39.7200 |
   | Exampleton | A town | 30.7800 | -39.6400 |
   | Example Mill Ruins | A place: the walls of a mill beside a stream | 30.5630 | -39.4120 |
   | Sample County Rail Bed | A place: an old rail line, now a path | 30.4410 | -39.5870 |
   | Mockford Grain Elevator | A place: seen from the road only | 30.6240 | -39.3050 |
   | Testbury Quarry Pond | A place: a flooded quarry with a loop path | 30.3290 | -39.7460 |
   | Exampleton Trestle | A place: a timber rail bridge | 30.7910 | -39.6550 |

   - There are no roads in the ocean, so fixture drive times come from the fake of ADR 0005, and a screenshot shows the fake map layer, never real map pictures.
   - A fixture is never made by changing a real place. Moving a real place's pin or swapping its name can be undone by anyone who knows the area.

### The guards

5. **The guard for real place names is a list that only the owner's machine has.**
   - `place-terms.txt` in the private folder holds one term a line: the towns, townships and counties around Home, the roads of Home's address, and every name in the seed, whether or not the place has been located. It is made on the owner's machine by a command that reads the seed (O4). Until the seed is loaded it holds at least the towns and counties around Home.
   - The pre-commit hook scans the staged lines for those terms, the commit-msg hook scans the message, and `pnpm check:personal` scans the tracked files. A term matches as whole words, with case ignored and spaces and punctuation folded.
   - A hit names the file, the line and the term's line number in the list. It never prints the term.
   - With no list, each check prints one line saying that place names are not being checked, and passes. A fresh clone and CI are in that state.
   - **CI can't have the list, so the hooks on the owner's machine are the only guard for these terms.** Nothing checks a commit made on another machine, in GitHub's web editor or with hooks off, and nothing checks text typed straight into an issue, a PR or the Project. The second guard is a habit: an example is written from decision 4's table, never from memory of a real place.
6. **Two guards that CI can run:**
   - `pnpm check` fails when a `lat` and `lon` pair in a fixture file falls outside the box of decision 4.
   - The forbidden paths and `.gitignore` grow to cover `.dev.vars`, `.wrangler/`, database files (`.sqlite`, `.sqlite3`, `.db`), SQL files outside `migrations/`, and track files (`.gpx`, `.kml`, `.kmz`).

   Decisions 5 and 6 are built by issue #22 in O2, before the first app code and the first local database.

### Backups and exports

7. **An export is a full copy of everything private, so it is rare, deliberate and encrypted.**
   - The first way back is D1's Time Travel, which restores the database in place to any minute of the last 7 days on the free plan ([D1 limits](https://developers.cloudflare.com/d1/platform/limits/), read 2026-12-30). No copy leaves Cloudflare.
   - An export is made by one command that the owner runs by hand: before a migration that changes data, and whenever the owner wants a copy that outlives the 7 days. Nothing schedules it. While it runs, other requests to the database wait ([D1 import and export](https://developers.cloudflare.com/d1/best-practices/import-export-data/), read 2026-12-30), which one user can live with.
   - It writes only into the private folder, and the command refuses any path inside a checkout.
   - It is encrypted with a passphrase before the command ends: the key comes from the passphrase by scrypt and the file is sealed with AES-256-GCM, both built into Node, so no extra tool is needed. The plain file is deleted in the same command, and the command fails loudly if it can't delete it.
   - The owner types the passphrase at the prompt. It is never an argument, never in a file and never stored. A lost passphrase means a lost export, and Time Travel is still there.
   - No command in this repo sends an export anywhere. Where the encrypted file is kept after that is the owner's choice.
   - Restoring is practised once in O2 on a local database with the invented region, so the way back is known to work before it is needed.

### Secrets

8. **Secrets are Worker secrets, placed by the owner, and nowhere else.**
   - They are the Access team's domain, the audience tag and the owner's sign-in address (ADR 0001), the drive-time service's key (ADR 0005) and the model's key (ADR 0006).
   - The owner places each with one command and types the value at its prompt ([secrets](https://developers.cloudflare.com/workers/configuration/secrets/), read 2026-12-30). A secret is never in git, never in the plain `vars` of the Worker's config, never in a web address, never in a log and never sent to the browser. The browser calls no outside service that needs a key; the Worker does.
   - On the owner's machine a development key, if the owner wants one, sits in `.dev.vars`, which git ignores. Tests need no key.
   - CI has no secrets at all.
   - A secret that reaches git, a log or a chat is spent. The owner replaces it at the provider. Rewriting history is not a fix.

### What leaves the database

9. **Private data leaves the database only in the calls a record names.** They are the calls listed in ADR 0005's decision 9 (drive times and walking checks, map tiles, the address lookup, the navigate link and the map checks of one place) and a dig's rough region (ADR 0006). The app loads no analytics, no error-reporting service, and no script or font from another host; the map's tile host is the one other host a screen talks to (ADR 0005). The Worker's logs hold ids, counts and times, never a coordinate, an address, a place name or a note.

### When something private gets in

10. Stop, and tell the owner what it was and where. A secret is replaced (decision 8). For anything else the owner decides what happens next, since cleaning a public history means a force push, which hard rule 2 bans without the owner's say, and it can't reach copies already taken.

## Consequences

- A builder has one table to copy fixtures from and one box to stay inside, and CI can prove the box.
- Real place names are guarded on the owner's machine only. That is weaker than a CI check and is said plainly, so nobody trusts it for more than it does.
- The private folder is one more thing to set up: one `git config` line on the owner's machine. Until it is set, the hooks say that place names are not being checked.
- A screenshot can never show the real map around the owner, even by accident, because fixtures sit in the ocean and use the fake map layer.
- An export takes a typed passphrase every time. That is the cost of a copy that is safe to keep.
- Issue #22 must land before O2 writes app code. `AGENTS.md` hard rule 4 now points here.

## Alternatives considered

**The list of terms inside the checkout, ignored by git.** It is simpler to find. It loses twice: a worktree has its own files, so a session working in one would not be guarded, and one forced `git add` or one edit to `.gitignore` would publish the most identifying list there is.

**A hashed list that CI could read.** Town and place names come from a small, known set, so anyone can hash every town in a region and compare. A committed list of hashes would give the region away.

**Real places with their pins nudged, as fixtures.** They look real because they are. A nudge can be undone and the names stay real.

**An invented region on land.** Any spot on land is somewhere. Lookups and map pictures there would return real things, and a reader could take it for a hint.

**Exports left unencrypted in the private folder.** One file would then hold Home and every walk in the clear, on a disk that other programs read and back up.

**Exports sent to a cloud drive by a command here.** It would put a third party's account between the owner and the copy. The owner can still do that by hand with the encrypted file.

**A private repo.** The owner chose a public one, and this record takes that as given.
