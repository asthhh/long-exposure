# How Long Exposure works

```
GRID files ──► feed ──► floor ──► tracks ──► league ──► habits ──► roll ──► viewer
(outside       rounds   maps from  paths     every      questions  one      light in
 the repo)     as       footsteps  without   round of   and what   file     WebGL 2
               arrays              holes     all teams  to expect
                                                 └────► check: did habits come back?
```

## Reading the feed (`feed.py`)

The feed repeats the positions of all ten players in every event. So one series can be read in one pass, line by line, and each round becomes about thirty snapshots until the bomb goes down or everybody is dead. Time zero is the moment the barriers drop. The ability supplement adds where the caster stood and looked at the moment of the cast; it is there for 99.5% of all casts.

856 series become 78 MB of small arrays. Of 2,081 games, 2,021 match the official score round by round. 59 have no rounds in the feed at all, and one shows seven rounds where the table has six.

## Drawing the floor (`floor.py`, `callouts.py`)

No picture of a map is used. Every sighting of a living player is a dot, all dots of all teams together are the floor. A grid of 40 cm cells says where people can walk. A room is every cell that is closer, on foot, to its name than to any other name; a bomb site lies in the middle of all bombs planted there.

A round only counts if three quarters of its sightings lie on the floor of its map. That is how two mislabelled games on Bind were found.

## Filling the gaps (`tracks.py`)

Two sightings are about a second apart, late in a round sometimes ten. If the straight line between them stays on the floor, that is the way. If not, the shortest way on foot is taken (Dijkstra on the floor grid). Steps faster than any player can run are teleports: the light stops and starts again somewhere else. Stretches guessed over more than a second and a half are drawn at half strength.

## Habits (`habits.py`)

A habit is a yes/no question asked of every round. There are eight kinds:

| Kind | Question | Called a habit from |
|---|---|---|
| setup | Is this trap set within 3 m of this spot, before the barriers drop? | 40% of rounds, 20 points above the league |
| lineup | Is this ability used within 3 m of this spot and 20° of this direction, in the first 25 s? | 30%, 20 points |
| post | Is this player, on this agent, in this room at 0:01 or 0:10? | 45%, 20 points |
| place | Is somebody (or are two) in this room at 0:01, 0:10 or 0:20? | 50%, 20 points |
| empty | Is nobody in this room? | 80%, 20 points |
| operator | Is the Operator in this room? | 40%, 20 points |
| site | Does the bomb go down here? | 45%, 12 points |
| duel | Is the first fight of the round in this room? | 30%, 15 points |

The league is every other team on the same map and side, for utility and posts only rounds with the same agent. The team itself is never part of its own league.

### What to expect

A team that did something in 9 of 12 rounds will not do it in 75% of the next ones. Part of the 9 was luck, and we only look because it was high. So the team's rate is pulled towards the league:

```
expect = (n + k · league) / (N + k)
```

`k` is the number of average rounds that are mixed in. It is not chosen, it is measured (`check.py`): for every match of 2025, the habits known before it are found with the same code the coach uses, and `k` is the number that would have predicted the match best (smallest log loss), for each kind of habit. The matches of 2026 are the test. Setups need k = 9, favourite sites k = 106: a site preference seen in thirty rounds is still mostly noise.

`python -m darkroom check` repeats all of it in twenty seconds.

### Double exposure

With about 25 rooms, two sets of rounds always differ somewhere. So the rounds are dealt into two piles at random 400 times, and the largest gap in any room is written down each time. "More than chance" means that at most one deal in twenty shows a gap this big anywhere. On pure noise it is wrong in fewer than one of ten tries (`viewer/test/count.test.ts`).

## A roll of film (`roll.py`)

One gzip file for a team on a map, about 0.8 MB for 160 rounds:

```
"LXR1"  u32 length  JSON header  arrays
```

The header holds teams, players, rounds, habits and the rooms; the arrays hold positions (int16, steps between frames, four frames a second), who is alive, the room of every player at every second, casts, kills, the league's rate for every room, second and shutter, and the league's density. Habits list the rounds in which they happened, so the viewer can count again after every filter.

## Light (`viewer/src/film.ts`, `segments.ts`)

All paths are cut into pieces of a quarter second, sorted by time, in one vertex buffer. An exposure from one moment to another is therefore one draw call over one run of that buffer. Each piece is a quad with the light a moving spot leaves behind: the same for every point of the way, more where the player waits. Light is added up in a 16 bit float layer, divided by the number of rounds, developed with a film curve, and spreads a little in two blurred copies. A texture with one texel per player and round holds colour and strength, so every filter only changes that texture.

`viewer/src/count.ts` counts rooms the way `roll.py` does. A test runs both on the demo rolls and compares them.

## The local server (`server.py`)

Bound to 127.0.0.1, because the data may not leave the computer. For the same reason there is no login; a host check keeps other pages from talking to it.

| Call | Does |
|---|---|
| `GET /api/shelf` | finished rolls and the result of the check |
| `GET /api/teams` | teams with their maps |
| `POST /api/rolls` | orders a roll: `team`, `map`, `cut`, `since`; answers with a job |
| `GET /api/jobs/{id}` | what the darkroom is doing, then the roll or the reason why not |
| `GET /api/rolls/{id}` | the film |
| `GET /api/floors/{map}` | the drawn floor |
| `GET`, `PUT /api/marks/{roll}` | kept habits, crossed out rounds, notes |

SQLite (`cache/rolls/table.db`):

```sql
roll (id primary key, team_id, team, map, cut, since, rounds, made)
mark (roll primary key, kept json, crossed json, notes, changed)
```

Without the server the same viewer runs from a folder or from one HTML file, with finished rolls and marks in the browser.

## Why not …

- **Next.js, Supabase, accounts?** The licence keeps the data on one computer. A hosted database would break it, and a login for a program that only answers its own computer protects nothing.
- **A language model?** Every number has to be counted, not told. The sentences are written by a function with eight cases.
- **A learned model of positions?** The licence forbids models that outlive the hackathon, and the check shows where prediction is possible at all.
