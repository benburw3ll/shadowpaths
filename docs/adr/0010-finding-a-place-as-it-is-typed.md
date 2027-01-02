# 0010. A place or an address is found as it is typed

- Status: Accepted (2027-01-02)
- Date: 2027-01-02
- Deciders: the owner (that it lists real places as they type, everywhere), the lead (the service and the rules below)
- Narrows: [0005](0005-drive-time-map-and-address-lookup.md), in decision 6 (the line "Nothing is looked up as the owner types"), decision 8 (the address lookup's row) and decision 9 (the address lookup's row, and the sentence that closes the table). The rest of 0005 holds.

## Context

The owner logged a walk at a well-known public spot by typing its name and its town. The only thing offered was "Somewhere new", which adds a place by that name with no location. Their words: they want "to select the real thing" from a list as they type, as an address finder does, and to have it everywhere.

What was true before this record:

- The walk log searched only the owner's own place list (`/walks/places`). A place that was not in it could only be added by name, with no point, and then waited under Places for a pin.
- Home and the other start points took a typed address and a press of **Look up**, which asked the U.S. Census geocoder once (ADR 0005, decision 6). That geocoder knows street addresses. It does not know a park, a landing or a ruin by its name.
- Add a place, a place's "where is it" sheet and the seed review's pin sheet took a tap on the map and nothing else. Most of the seed's places still wait for a location that way.
- ADR 0005 ruled out any lookup as the owner types, and ADR 0002 lets Home leave the database only in the calls a record names.

What the search has to satisfy: it is free, needs no account and no card (the owner's rule in ADR 0005), its terms allow a search as the owner types, and it knows places by name as well as addresses.

The service's terms were read on 2027-01-02 from [its page](https://photon.komoot.io/) and [its repository](https://github.com/komoot/photon). They say the public server may be used by a project as long as the use is fair, that heavy use is throttled, that nothing promises it stays up, and that a project with more than occasional searches should run its own copy. They name no key, no numbers for a limit, and no rule about what may be typed into it.

## Decision

### 1. Every box that asks where something is lists what the map has

- As the owner types, a list headed **On the map** shows real places and addresses under the box. One tap takes the thing itself, with its point.
- It is on every screen that asks where something is: the walk log's "Where did you walk?", Add a place, a place's "where is it" sheet, the seed review's pin sheet, and Home and the other start points.
- It is one part of the app, `MapMatches` and `MapFinder` in `src/app/features/start/OnTheMap.tsx`, over one route, `POST /api/v1/start/suggest`. A screen never calls a search by itself.
- The old ways stay: a name typed with no match, **Look up**, and a pin dropped on the map.
- When a found point takes the pin, the map goes to it at once and close in, so the next tap means one spot.

### 2. The search is Photon, on the open map's data

- Photon is the open map's own search-as-you-type geocoder, run by komoot as a public server. It needs no key and no account.
- Its address is the setting `map.search_url`. If the server ends, another copy of Photon takes its place with no change to code.
- The Worker asks for at most 6 rows, in English, and waits 4 seconds.

### 3. When it is called

- After a pause of 300 ms in the typing, from three letters on: one call for each pause, not for each letter.
- An answer is kept in the app for a minute, so the same words are not asked twice. A call that fails is not sent again by itself.
- A "where is it" sheet, of a place or of a seed place, asks once for the place's own name as it opens, so the match is there without typing.
- Nothing else calls it: no screen asks on a timer, and no command does.

That is a person typing a few names a day, which is the occasional use the server allows. A feature that would ask for many places at once (naming every place of a pull, say) must not use this server.

### 4. The Census geocoder stays beside it

- The open map lacks many house numbers, and the Census geocoder has them. So when the words read like a street address (a house number and at least three more words), the Worker asks both at once.
- Up to three exact addresses come first in the list. A row of the map that is the same address, within 150 m of one of them, is left out.
- **Look up** still asks the Census geocoder alone, as ADR 0005 has it.

### 5. What a row is

- A kind (`place`, `address` or `area`), a name, a line that says where (the town and the state), and a point. At most 8 rows.
- A row the search gives with no name is dropped. Two rows with the same name and the same town get their street in front, so they can be told apart.
- A row is never stored. Only what the owner picks is saved, by the route that saved it before.

### 6. A match that is already in the list opens that place

- Each row is checked against the owner's place list with the duplicate rule of ADR 0004: the same reference on the open map, or near and alike within 150 m.
- Such a row says "In your places", and a tap opens the place that is there. It never makes a second one.

### 7. A pick gives a location and nothing else

- A place added from a match is a place typed in by the owner: its source is `owner`, its name and its point come from the match, and nothing more.
- Its access stays `unknown`, its dogs `unknown`, and it has no parking spot. So it is never a pick until it has been checked like any other place (hard rules 5 to 7). Being on the map is not being legal to walk.

### 8. Who sees what

This replaces the address lookup's row in ADR 0005, decision 9, and adds to the calls in which something about the owner's whereabouts leaves the database.

| Service | Who calls it | What it sees | How that is kept small |
| --- | --- | --- | --- |
| The map's search (Photon) | The Worker | The words typed so far, and a point near Home. In a "where is it" sheet, the place's name | The server sees Cloudflare's address, never the phone's. The point is Home rounded to one decimal place, about ten kilometres, and is only a hint to list nearer matches first. Home's own point is never sent. The Worker keeps none of it and logs none of it |
| Address lookup (Census) | The Worker | The typed address: once for each press of **Look up**, and as it is typed once it reads like a street address | A pin sends nothing |

- **The Home box is one of these boxes.** So the owner's home address, as they type it, reaches the search. That is the cost of the list the owner asked for. A pin still sets Home with no call at all.
- A contact address goes in the User-Agent only when `sources.contact` is set (ADR 0004).

### 9. When the search does not answer

- The list says so in one quiet line, and every old way still works. Nothing waits on it.
- With the Census geocoder down, the map's rows are shown alone. With the map's search down and an address typed, the exact addresses are shown alone.

### 10. The seam and its fake

- The `address-lookup` seam gains `suggest(text, near)` beside `lookup`. The rest of the app talks to the seam.
- Its fake answers from a fixed table of the invented region's places and addresses (ADR 0002). Tests and `pnpm dev` use it, and `address` in `REAL_SERVICES` switches both services on for `pnpm dev`.

## Consequences

- A known spot is picked by its name and lands with its location, so a walk there no longer leaves a place with no point behind.
- The seed's places that wait for a location get one in a tap where the map knows the name.
- Words the owner types now leave the app as they type them, to a company's public server. ADR 0005 had ruled that out, and this record is where it changes.
- The app leans on one more free service with no promise of staying up. When it is gone the screens work as they did before this record.
- `AGENTS.md` and `docs/ARCHITECTURE.md` name the search.

## Alternatives considered

**Nominatim.** It is the open map's other geocoder. Its policy forbids lookups as the user types and asks that no personal data be sent ([usage policy](https://operations.osmfoundation.org/policies/nominatim/)), as ADR 0005 found.

**The Census geocoder alone, asked as the owner types.** It is what the app had. It matches whole street addresses and knows no place by its name, which is the case the owner hit.

**Searching only the owner's own place list.** It is what the walk log had. It can't find a place that is not in the list yet, and the list holds only the states pulled so far.

**A geocoder with a key and a free plan.** It means an account and one more secret for the owner to make and place, for a convenience. None was looked into further while a service with no key does the job.

**Running a copy of Photon.** Its index of the open map is far larger than anything the Worker's free plan holds, and it needs a server that is always on. It is where this goes if the public server ends or the use stops being occasional.

**A paid maps platform.** The owner decided against it (ADR 0005).
