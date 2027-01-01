# Shadowpaths

A private walk-finder for one person and their dog.

Tell it how far you want to drive and what kind of place you are in the mood for (abandoned, odd, industrial, urban, wild, nobody around) and it answers with a few places you have not walked yet, each with a real place to park. After the walk, one short card logs it. The next ask is better for it.

## Where it stands

The first pass is built, and it is live for its one owner behind a sign-in. Its place list is filling from the open sources, a day's share at a time. No drive time has come from the routing service yet, and no research run has reached a model. The screens below show invented places.

| An ask | The place chosen, with no signal | The card after a walk | What a dig brought back |
| --- | --- | --- | --- |
| <img src="src/app/features/ask/__screenshots__/ask-375.png" width="200" alt="The ask screen: two dials for the drive and the walk, and the kinds of place"> | <img src="src/app/features/ask/__screenshots__/chosen-no-signal-375.png" width="200" alt="The chosen place and its parking spot, read with no signal"> | <img src="src/app/features/walks/__screenshots__/walk-card-375.png" width="200" alt="The card filled in after a walk"> | <img src="src/app/features/digs/__screenshots__/dig-result-375.png" width="200" alt="The finds of a dig that passed the checks"> |

Every place in these pictures is invented.

## What it does

- **Ask.** Set how far to drive and how long to walk, and pick the kinds of place. It answers with up to three places not walked yet and one wildcard, each with why it was chosen, its parking spot and a button that hands that spot to the phone's maps app. The last picks and the chosen place still open with no signal.
- **Log.** One tap on a rating logs a walk. The rest of the card is optional, and it corrects the place list: a bad parking spot stops counting, and an access problem takes the place off the picks until the owner settles it.
- **Places.** Every place shows its facts, each with its source and date. The owner can add a place, correct it, have it checked against the map, or take it off the list.
- **Dig.** A button sends a model to look for new places for one ask. Code checks each find against map data before it is kept, and a monthly cap on the cost refuses the next one when the money is used.
- **Taste.** One page shows what the cards have taught it, and the owner can correct each line.

The place list is filled by commands on the owner's machine: a private file of places already known, and open data for one state at a time.

## Run it

Node 26 and pnpm 12.

```sh
pnpm install
pnpm sp dev-seed --home   # fill the local database with invented places, and an invented Home
pnpm dev                  # the app and its API at http://127.0.0.1:5210, with local state in .dev-home/
pnpm check                # the guards, types, lint, tests, a build and the browser tests
pnpm sp                   # the commands for the owner's machine
```

Before the first `pnpm check`, run `pnpm exec playwright install chromium` for the browser tests.

Tests never reach the network: every outside service sits behind a seam with a fake, and `pnpm dev` uses the fakes too.

## The docs

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the shape and the Roadmap.
- [docs/adr/](docs/adr/) holds the decisions and the reasons for them.
- [docs/deploy.md](docs/deploy.md) has the steps that put it live on Cloudflare's free plan, what to do after that, and the way back.
- [AGENTS.md](AGENTS.md) has the words the project uses and the rules every change follows.

## What it will not do

- **Suggest a place with nowhere to park.** Every place needs a parking spot before it can be picked, and the kind of parking (lot, street, pull-off) is always shown.
- **Send anyone onto private land.** Each place carries an access status, and only places that are legal to walk are picked. Posted land is never suggested.
- **Send a dog where dogs are banned.** A place that bans dogs is never picked.
- **Repeat itself by accident.** Picks are places not walked yet. A place already walked can show beside them, marked as already been.
- **Invent places.** Every place keeps its source and the date it was last checked. What an AI research run finds is checked against map data before it is saved.

## Privacy

The code is public. The owner's start point, walks, place list and taste live only in a private database behind a sign-in. Everything in this repo (tests, screenshots, issues) uses invented places.
