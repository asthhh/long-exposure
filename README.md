# Long Exposure

**Every round a VALORANT team has played on a map, in one picture. What they always do glows. What they did once fades.**

![Two exposures of FlyQuest Red attacking Haven: warm light for rounds that ended on A, cool light for C](docs/double-exposure.jpg)

A coach who prepares for a team watches its rounds one after another. Long Exposure plays them all at once, like a camera with an open shutter: every player is a small light, and light adds up. Then it answers the question that matters on match day: how much of this will still be there next time?

Made for Cloud9 x JetBrains, category 1 (VALORANT scouting). It reads the GRID starter data: 856 series, 2,081 games, 41,356 rounds.

## What it found

**Half of what looks like a habit is gone in the next match.** For every match in the data we wrote down the habits a team had shown before it, and then looked. 28,188 habits. The expectation was measured on 2025 and tested on 2026:

| Kind of habit | Looked like | Expected | Came | League | What is left |
|---|---|---|---|---|---|
| Setups (traps, walls, turrets) | 66% | 52% | 54% | 19% | 74% |
| First utility | 46% | 31% | 31% | 12% | 55% |
| Starting posts | 62% | 46% | 45% | 28% | 49% |
| Rooms they hold | 67% | 49% | 48% | 38% | 34% |
| Rooms they leave empty | 91% | 74% | 74% | 65% | 33% |
| Operator spots | 50% | 22% | 24% | 19% | 16% |
| Favourite site | 64% | 48% | 48% | 46% | 11% |
| First fight | 36% | 17% | 15% | 13% | 11% |

A setup is worth a plan. A favourite site is hardly worth a sentence.

**Cloud9 GC gives its Lotus attack away** (76 attack rounds, July to September 2026).
- Sarie's Viper wall goes up from A Lobby in 74 of 76 rounds. The league does that in 14%.
- Ten seconds into the round, somebody is at C Mound in 18 of the 31 rounds that end with a plant on C, and in 2 of the 20 that end on A. Random splits of the same rounds show a gap this big less than one time in twenty.
- So: walk through C Mound on A rounds too, and move the wall now and then.

**FlyQuest Red, the evening before 20 July 2026.** Cloud9 GC lost that match 0–2. Long Exposure, fed only with matches before that day, lists 18 habits on Haven and Pearl. It expected them 118 times in 190 chances. They came 115 times.
- Haven: melya's Viper wall from B Site, seen in 58 of 64 rounds, came in 11 of 12. Jazzyk1ns' alarmbot at B Site, 44 of 76, came in 8 of 12.
- One was gone: melya's poison cloud at C Link, 47 of 64 before, 0 of 12 that day. The film shows where it went.
- Pearl: two or more start on A Site in 33 of 41 rounds (league 54%). After a plant on A their defence won 10 of 17 rounds, after a plant on B only 4 of 14.

## Use it

**The demo** needs nothing: open `Long Exposure.html` (built with `npm run build:one`). It holds four finished rolls.

**The whole darkroom** develops any of 160 teams on any map in seconds, on your own computer:

```bash
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git
cd long-exposure
pip install -e .
python -m darkroom prepare          # once, about fifteen minutes on two cores
cd viewer && npm install && npm run build && cd ..
python -m darkroom serve            # http://127.0.0.1:8017
```

If the data is somewhere else, set `STL_DATA_DIR`. Everything built from it stays in `cache/`, which git ignores.

In the terminal:

```bash
python -m darkroom habits "FlyQuest Red" haven --cut 2026-07-20 --since 2026-01-01
python -m darkroom check            # the table above, from the data
```

## What you can do with a film

- **Ask in a sentence.** Team, map, side, rounds (won, lost, after a loss, full buys, with an Operator, one match, with one agent) and whose light is on.
- **Set the shutter** to 2, 5, 10 or 20 seconds, or B for everything since the barriers dropped, and pull the clock on the film's edge. Left of 0:00 is the setup: every trap, wall and turret before the round.
- **Point at a room** to read its light: in how many rounds somebody was there, who, and how often other teams are.
- **Open a habit.** The film runs to its moment. Each habit shows every round as a tick, the league, and what to expect next time.
- **Double exposure**: two sets of rounds in two lights, and the rooms where they differ by more than chance.
- **The negative**: where other teams go at this moment and this one never does.
- **The contact sheet**: every round as a frame. Watch one, or cross it out with the grease pencil.
- **The match card**: keep the habits your players should know and print one page.
- **Show what came back**: the match after the cut, held against everything that was expected.

## No picture of a map was used

The maps draw themselves. Walls, boxes, doors and even the ziplines on Fracture appear because 8.7 million sightings of players leave them dark. That also caught a mistake in the data: in two series a game on another map is glued onto a game on Bind, and those rounds do not fit the floor.

## Under the hood

`darkroom/` (Python) reads the feed, draws the floors, fills the gaps between sightings, finds the habits and checks them. `viewer/` (TypeScript, React, WebGL 2) adds up the light. How both work, the file format, the database and the numbers behind "expect": [docs/how-it-works.md](docs/how-it-works.md).

```bash
pip install -e ".[dev]" && pytest                      # a made-up league, no licensed data needed
cd viewer && npm test
```

The browser tests and the one-file demo use four finished rolls. They are made from the data, so they are not in the repository either:

```bash
python -m darkroom excerpt "FlyQuest Red:haven:2026-07-20:2026-01-01" "FlyQuest Red:pearl:2026-07-20:2026-01-01" \
                           "3429:lotus::2026-01-01" "3429:haven::2026-01-01"      # 3429 is Cloud9 GC
cd viewer && npx playwright install chromium && npm run build && npm run e2e
npm run build:one                                      # dist-one/index.html
```

## What it cannot do

- Players are seen about once a second, not every frame. Between two sightings the way is a guess along the floor, and longer guesses are drawn weaker.
- The data knows where a player stood and looked when using an ability, not where the thing landed. Landing spots are estimates and only drawn; the counting uses the exact position of the hand.
- Smokes from above (Brimstone, Astra, Clove, Tejo's missiles) carry no place at all, so they are never called a habit.
- With fewer than ten rounds nothing is called a habit. A new line-up starts from zero: at least four of the five players have to be the same.

## Data and licence

The code is MIT. The match data by GRID is licensed for this hackathon only and is not in this repository, not even in parts. The aggregates in `darkroom/shared` (the drawn floors and the table above) hold no single match. Schibsted Grotesk and Routed Gothic are under the SIL Open Font License. Room names are the ones the game shows, listed by [valorant-api.com](https://valorant-api.com).

Long Exposure is not affiliated with or endorsed by Riot Games, GRID, Cloud9 or JetBrains.
