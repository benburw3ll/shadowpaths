# The drive-time service: what its pages say

- **Read:** 2026-12-31, each page in full, in a browser. No account was made and no request was sent.
- **For:** [ADR 0005](../adr/0005-drive-time-map-and-address-lookup.md), decision 1. The code is `src/worker/seams/drive-time/openrouteservice.ts`.

The service is openrouteservice, run by HeiGIT. Three things had to be known before the adapter was written, and none of them rules it out:

| Question | Answer | Page |
| --- | --- | --- |
| How much may the free plan ask? | 500 matrix requests a day and 40 a minute | [Plans](https://account.heigit.org/info/plans) |
| Does signing up ask for a card? | No. The form asks for a name, a use case, an email and a password, and there is no payment field | [Sign-up](https://account.heigit.org/signup) |
| May a result be stored? | Yes. Nothing in the terms forbids it | [Terms](https://account.heigit.org/info/tos) |

## Quotas

The free plan is called Standard.

| Request | A day | A minute | In one request |
| --- | --- | --- | --- |
| Matrix (drive times) | 500 | 40 | 3,500 pairs |
| Directions (a way on foot) | 2,000 | 40 | 50 points |

The last column is from [the hosted API's restrictions](https://giscience.github.io/openrouteservice/hosted-api-restrictions). A run for one start point is one matrix request for each `drive.batch_size` spots (500), so 5,000 spots cost 10 of the day's 500.

Going over a limit answers with an error. Doing it again and again can get the key blocked, which is one more reason the app never asks twice: a failed batch is written as estimates, and the rest of that run makes no call.

## Storing and showing results

- Results come under CC BY-SA 4.0. That asks for credit, and for the same licence on a copy that is shared. The app shares none.
- The credit reads "© openrouteservice by HeiGIT | Data from OpenStreetMap". It is shown under "Drive times" on Settings.
- The terms allow one account for each person.

## What is sent

The terms forbid sending personal data. They don't say whether a bare pair of coordinates counts. So a matrix request holds the start point rounded to `drive.origin_round_decimals` places (2, about a kilometre), the parking spots, and nothing else: no name, no address and no id. The rounding is inside the adapter, so no caller can skip it, and a test reads the request to prove it. A way on foot is asked between a parking spot and a place, and never from a start point.

## The requests

- **Base address:** `https://api.heigit.org/openrouteservice/v2`, held in the setting `drive.service_url`. ADR 0005 was written when the service lived at `api.openrouteservice.org`; that host now answers 410 Gone.
- **Key:** raw in the `Authorization` header, with no `Bearer`. Without one the answer is 401.
- **Drive times:** `POST /matrix/driving-car` with `locations` (longitude first, the origin at index 0), `sources` `["0"]`, `destinations` as a list of indexes, and `metrics` `["duration", "distance"]`. The answer has `durations` in seconds and `distances` in metres, one row for the one origin. A spot no road comes near has null in both ([matrix](https://giscience.github.io/openrouteservice/api-reference/endpoints/matrix/); the null is from [the service's code](https://github.com/GIScience/openrouteservice/blob/main/ors-engine/src/main/java/org/heigit/ors/matrix/MatrixSearchContextBuilder.java)).
- **A way on foot:** `POST /directions/foot-walking` with `coordinates`, and `radiuses` of 150 m, the most that either end may lie off a mapped way (ADR 0004, decision 6). The length is `routes[0].summary.distance`. Error 2009 (no route) and 2010 (no way near a point) mean there is no way on foot ([error codes](https://giscience.github.io/openrouteservice/api-reference/error-codes)). Every other failure means the service did not answer.

## Not checked

No request was made with a key, because only the owner can make the account. The shapes above come from the service's docs and code. The first run with a key proves them: every drive under "Drive times" on Settings turns from an estimate to a time by road.
