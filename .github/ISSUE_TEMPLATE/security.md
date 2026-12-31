---
name: Security advisory
about: Track a published advisory in a dependency. Not for reporting a new vulnerability here.
labels: [security]
---

<!-- No names, health, money, habits, machines, accounts, secrets or photos. Trim personal values out of logs. -->

<!-- Only for an advisory that is already public. A new vulnerability in this repository, or how to exploit an advisory here, never goes in an issue: tell the owner privately. -->

**Advisory**
The advisory's id or link (GHSA or CVE).

**Severity**
low / medium / high / critical

**Affected package and version**
The package, the versions the advisory names, and the version this repository has.

**Reachable here?**
"Not reachable" and why, or which part uses the affected code once the fix has merged. While a reachable one is unfixed, write only "reachable, tracked privately", and keep which part and why in a private draft security advisory.

**Fix path**
A bump, a patch, or a waiver with an end date.

**Needs the owner**
Any repository setting that must change, which only the owner can do. "None" when there is none.

Add this issue to the Shadowpaths Project with Area, Version and Agent set (AGENTS.md, Picking work).
