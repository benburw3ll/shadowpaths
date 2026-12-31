# Shadowpaths

A private walk-finder for one person and their dog.

Tell it how far you want to drive and what kind of place you are in the mood for (abandoned, odd, industrial, urban, wild, nobody around) and it answers with a few places you have not walked yet, each with a real place to park. After the walk, one short card logs it. The next ask is better for it.

## Where it stands

Nothing is built yet. The plan is being written in the open:

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the planned shape and the Roadmap.
- [docs/adr/](docs/adr/) holds the decisions as they are made.
- [AGENTS.md](AGENTS.md) has the words the project uses and the rules every change follows.

## What it will not do

- **Suggest a place with nowhere to park.** Every place needs a parking spot before it can be picked, and the kind of parking (lot, street, pull-off) is always shown.
- **Send anyone onto private land.** Each place carries an access status, and only places that are legal to walk are picked. Posted land is never suggested.
- **Send a dog where dogs are banned.** A place that bans dogs is never picked.
- **Repeat itself by accident.** Picks are places not walked yet. A place already walked can show beside them, marked as already been.
- **Invent places.** Every place keeps its source and the date it was last checked. What an AI research run finds is checked against map data before it is saved.

## Privacy

The code is public. The owner's start point, walks, place list and taste live only in a private database behind a sign-in. Everything in this repo (tests, screenshots, issues) uses invented places.
