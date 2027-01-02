# 0011. The device asks the map's search itself, and a start point's address never reaches it

- Status: Accepted (2027-01-02)
- Date: 2027-01-02
- Deciders: the lead (the owner asked for the list in ADR 0010; this is how it has to be asked for on the live app)
- Narrows: [0010](0010-finding-a-place-as-it-is-typed.md), in decision 1 (the start points' box), decision 2 ("The Worker asks"), decision 3 (when the start points' box asks), decision 8 (who sees what) and decision 9. The rest of 0010 holds.

## Context

ADR 0010 put a list of real places under every box that asks where something is. The Worker asked the search (Photon's public server), so that the server saw Cloudflare's address and never the phone's.

On the live app that did not work. What was measured on 2027-01-02, the day it was deployed, with plain words such as "city hall":

- The live route `POST /api/v1/start/suggest` answered "The map search is not answering" for 14 of 15 searches. Each refusal came back in about 200 ms, far inside the 4 seconds the Worker waits, so the search had answered the Worker with a refusal and had not been slow.
- The same searches answered every time from a desktop computer (5 of 5) and from the live app's own page in a browser (3 of 3).
- The search answers a page of any site: it sends `Access-Control-Allow-Origin: *`.

The likely cause is that the public server limits each network address, and a Worker's calls leave from addresses it shares with every other Worker that uses the same server. That is an inference: the Worker did not log the status it was given. It does now (decision 7).

What a fix has to satisfy: the list works on the live app, it stays free with no account (ADR 0005), and Home is not given away by it. ADR 0005 already keeps Home from the tile host, which is the one other service the device calls itself: the map opens on the picks and not on Home, and a found address is confirmed with no map.

## Decision

### 1. For a place, the device asks the search

- The page asks the search itself, and the search answers it. These are the boxes for a place: the walk log's "Where did you walk?", Add a place, a place's "where is it" sheet and the seed review's pin sheet.
- `GET /api/v1/start/map-search` tells the page where the search is (the setting `map.search_url`) and the rough point to prefer answers around: Home rounded to one decimal place, as in ADR 0010. The page keeps that answer for ten minutes and asks again after Home moves.
- The call is the one ADR 0010 describes: the words, at most 6 rows, in English, and the rough point. It waits 4 seconds. `src/shared/map-search.ts` holds what is asked and how the answer is read, for the page and the Worker alike.
- The call carries no cookie and no referrer, and no header that would make the browser ask leave first. So it is still one call for each pause in the typing.

### 2. The Worker still says what is in the list, and adds the exact addresses

- The page sends the words and the rows it was given (`on_map`, at most 8) to `POST /api/v1/start/suggest`.
- The Worker checks each row against the place list with the duplicate rule (ADR 0010, decision 6), and puts the Census geocoder's exact addresses in front when the words read like a street address (ADR 0010, decision 4).
- The rows are the device's own word for what the search said. They are shown and never stored. Only what the owner picks is saved, by the route that saved it before, and a place added that way is still unchecked (ADR 0010, decision 7).

### 3. When the device's call fails, the Worker asks

- If the search does not answer the page, or a content blocker stops the call, the page sends the words with no rows. The Worker then asks the search as ADR 0010 had it.
- If that fails too, the list says so in one quiet line (ADR 0010, decision 9).

### 4. A start point's address never reaches the search

- The box for Home and the other start points is not one of decision 1's boxes. Nothing typed there is sent to the search, from the device or from the Worker.
- Once the words read like a street address (a house number and at least three more words), the page asks the Worker, and the Worker asks the Census geocoder alone. The exact addresses are listed under the box, with no press of **Look up**. Until then nothing is asked.
- With the geocoder down the list stays empty and says nothing. **Look up** is where that is said, as before.
- This takes back one line of ADR 0010, decision 8: "the owner's home address, as they type it, reaches the search". It no longer does.

The reason is the one ADR 0005 gives for the tiles. A call from the device shows the service the device's network address. At home that address and the home address together say who lives where, to a company the owner has no account with.

### 5. Who sees what

This replaces both rows of ADR 0010, decision 8.

| Service | Who calls it | What it sees | How that is kept small |
| --- | --- | --- | --- |
| The map's search (Photon) | The browser. The Worker only when the browser's call failed | The device's network address, the site the page is on, the words typed so far for a place, and a point near Home. In a "where is it" sheet, the place's name | No key, no account, no cookie, no referrer. The point is Home rounded to one decimal place, about ten kilometres. Never a start point's address. The Worker keeps none of it and logs none of it |
| Address lookup (Census) | The Worker | The typed address: once for each press of **Look up**, and as it is typed once it reads like a street address | A pin sends nothing |

- The browser names the site of the page in every call to another host (its `Origin`). That can't be turned off for a call whose answer the page reads. The page's path is not sent.

### 6. The fake, and the tests

- The `address-lookup` seam gains `searchUrl()`. The fake answers null, so in tests and `pnpm dev` the page asks the Worker and no outside host is called. `address` in `REAL_SERVICES` switches the real search on for `pnpm dev`, and the page then asks it from the browser.
- A browser test stands a search up on the test server's own address and proves the whole path: the call, what is sent to the Worker, and the list.

### 7. The Worker logs the status when the search turns it away

- The line `map_search_no_answer` holds the status and nothing else (0 when no answer came at all). It never holds what was typed.

## Consequences

- The list works on the live app.
- The search's server now sees the owner's device address beside the place names they type, as any map site does. Under ADR 0010 it saw Cloudflare's address.
- The owner's home address no longer goes to the search at all, which is less than ADR 0010 sent.
- A start point can't be found by a name as it is typed (a hotel, say). Its address, **Look up** or a pin still set it.
- Whatever `map.search_url` names must answer a browser. A copy of Photon that takes the public server's place has to send `Access-Control-Allow-Origin`.
- `AGENTS.md` and `docs/ARCHITECTURE.md` say who asks.

## Alternatives considered

**Keep asking from the Worker, and try again when it is refused.** The refusals are the server limiting a shared address. Pressing on it is the opposite of the fair use its terms ask for, and the list would still fail most of the time.

**Another free search, asked from the Worker.** ADR 0010 found none: Nominatim forbids a search as the owner types, and the others need an account and a key.

**Running a copy of Photon.** It needs a server that is always on, as ADR 0010 says. It stays the way out if the public server ends.

**Letting the device ask the search for a start point too.** It would give the full list under the Home box. It would also hand a company the device's address and the home address together, once, as Home is set. It is one switch on the box (`addressesOnly`) if the owner wants the list there more than that.
