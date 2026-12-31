# The seed file

A seed is a list of places already known, loaded once. It fills the walk log with walks from before the app and tells every later ask which places are already been. It is a development step on the owner's machine, not a feature of the app.

The file is private. Keep it in the private folder ([ADR 0002](adr/0002-public-repo-and-private-data.md), decision 3), never in a checkout: the commands below refuse a path inside one. They print counts, never a record.

## The file

One JSON file, saved as UTF-8:

```json
{
  "format": "shadowpaths-seed",
  "version": 1,
  "records": [
    { "ref": "1", "name": "Testbury Quarry Pond", "rating": "loved" },
    { "ref": "2", "memo": "the walk along the old timber bridge" },
    {
      "ref": "3",
      "name": "Sample Pump House",
      "walked": "yes",
      "walked_on": "2024-10-05",
      "rating": "fine",
      "summary": "A brick pump house beside a dry canal.",
      "tags": ["industrial"],
      "lat": 30.512,
      "lon": -39.481
    }
  ]
}
```

A longer example is [`fixtures/seed/sample-county.seed.json`](../fixtures/seed/sample-county.seed.json). Every place in it is invented.

## A record

A record needs a `ref`, and a `name` or a `memo`. Everything else may be left out, and an empty text or `null` counts as left out.

| Field | What it is |
| --- | --- |
| `ref` | The record's own key in this file, such as a number or a word. No two records share one. It is how a second load knows a record, so never change it once the file has been loaded |
| `name` | What the place is called |
| `memo` | For a record with no name: a note of what the walk was. No name is ever made up for it |
| `walked` | `yes`, `no` or `unknown`. Left out, it is `unknown` |
| `walked_on` | The day, as `YYYY-MM-DD` |
| `rating` | `loved`, `fine` or `never-again` |
| `summary` | A line on what is there |
| `tags` | A list of tag slugs, such as `rail-bed`. A tag the app does not have is dropped and counted |
| `lat`, `lon` | Where the place is, in degrees. Both or neither |

A rating or a day says the place was walked, so `walked` can be left out beside them. With `"walked": "no"` the record is refused.

## What a record becomes

| The record | In the app |
| --- | --- |
| A name | A place with no location yet, which waits for a pin or a match |
| A name with a point | A candidate. If a place with that name is within 150 m in the list already, the record joins it and no place is added |
| `walked` `yes` | A walk of that place, with its day if there is one |
| A rating | A card that holds the rating alone. `never-again` also retires the place for good |
| A memo and no name | A walk with no place, which can be tied to a place later |

None of them can be a pick as it comes in: it has no parking spot and nobody has checked whether the owner may be there.

Two records with the same name stay two places, because nothing in the file says they are one. The app can merge them.

## Loading it

Give the file's full path, or its name alone when it is in the private folder. Look first, then load:

```sh
node cli/index.ts seed-load "<file>" --remote --dry-run
node cli/index.ts seed-load "<file>" --remote
```

It checks the whole file before it writes. A record it can't take is refused by its position in the file, counted from 1, and holds up no other. Put it right and run the command again: a second load adds only what is not there.

`--remote` is the hosted database, the one the app uses. `--local` is this checkout's own database, which is for invented places only. The command takes one of the two and does nothing without it, so a list of real places never lands in a checkout by mistake.

Then add its names to the list that keeps real place names out of commits:

```sh
node cli/index.ts seed-terms "<file>"
```

It adds each name to `place-terms.txt` in the private folder, one a line, and leaves the lines that are there alone. A name that is one common word is refused wherever that word stands in a commit, so the command says how many of those it added. Take out a line that gets in the way.
