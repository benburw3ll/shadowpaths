# Decision records

Why Shadowpaths is built the way it is. One file per decision, numbered, never edited once accepted: to change one, write a new one that supersedes it. Copy `0000-template.md`.

| ADR | Decision | Status |
| --- | -------- | ------ |
| [0001](0001-stack-and-hosting.md) | The stack and where the app is hosted: a React app rendered in the browser and its API on one Cloudflare Worker, a D1 database, and Cloudflare Access with the Worker checking every request | Accepted |
| [0002](0002-public-repo-and-private-data.md) | What the public repo may hold and where private data lives: the two lists, the private folder, the invented region, the guards, encrypted exports and secrets | Accepted |

Decisions still to write are issues in the **O1 · Decide the shape** milestone.
