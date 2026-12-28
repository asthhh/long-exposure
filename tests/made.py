"""A small made-up league in the format of the GRID files, so the tests need no licensed data.

The map is a ring: a square of corridors around one solid block, with a closed room of its own for each name.
"""

from __future__ import annotations

import csv
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np
import zstandard

MAP = "ring"
INNER = 1950  # half of the block in the middle
NAMES = "A:Site:2200:2200;A:Main:2200:0;B:Site:2200:-2200;B:Main:0:-2200;AttackerSide:Spawn:-2200:0;Mid:Door:0:2200"
SPOTS = {"A Site": (2200, 2200), "A Main": (2200, 0), "B Site": (2200, -2200), "B Main": (0, -2200), "Attacker spawn": (-2200, 0), "Mid Door": (0, 2200)}
TEAMS = {str(i): f"Team {i}" for i in range(1, 9)}
HABIT = "7"  # this team does one thing in nearly every round
TRAP = (2300.0, 100.0)
FIRST_DAY = datetime(2026, 1, 5, 18, tzinfo=UTC)


def people(team: str) -> list[str]:
    return [f"{int(team)}0{i}" for i in range(5)]


AGENTS = ["cypher", "omen", "sova", "jett", "viper"]


class Maker:
    def __init__(self, folder: Path, seed: int = 1):
        self.folder, self.rng = folder, np.random.default_rng(seed)
        for d in ("val", "val-ability-supplements", "meta"):
            (folder / d).mkdir(parents=True, exist_ok=True)
        self.series: list[dict] = []
        self.games: list[dict] = []
        self.ids = 0

    def walk(self, corner: int, steps: int) -> list[tuple[float, float]]:
        """Around the ring from one of its corners, never through the block."""
        loop = [(-2200, -2200), (-2200, 2200), (2200, 2200), (2200, -2200)]
        at = np.array(loop[corner % 4], "f8")
        way, k = [tuple(at)], corner
        turn = 1 if self.rng.random() < 0.5 else -1
        while len(way) < steps:
            goal = np.array(loop[(k + turn) % 4], "f8")
            left = goal - at
            far = np.hypot(*left)
            if far < 1:
                k += turn
                continue
            at = at + left / far * min(far, 420)
            way.append((float(at[0] + self.rng.normal(0, 60)), float(at[1] + self.rng.normal(0, 60))))
        return way

    def match(self, name: str, a: str, b: str, day: int, rounds: int = 20) -> None:
        start = FIRST_DAY + timedelta(days=day)
        out, aims, t = [], [], start
        score = {a: 0, b: 0}
        game = f"game-{name}"

        def stamp(s: float) -> str:
            return (t + timedelta(seconds=s)).isoformat(timespec="milliseconds").replace("+00:00", "Z")

        def state(where: dict | None = None, attack: str = a) -> dict:
            teams = []
            for team in (a, b):
                ps = []
                for i, p in enumerate(people(team)):
                    x = {"id": p, "name": f"player{p}", "character": {"id": AGENTS[i]}, "loadoutValue": 3900,
                         "inventory": {"items": [{"id": "operator" if i == 3 and team == a else "vandal"}]}}  # fmt: skip
                    if where:
                        x["position"] = {"x": where[p][0], "y": where[p][1]}
                    ps.append(x)
                teams.append({"id": team, "name": TEAMS[team], "score": score[team], "side": "attacker" if team == attack else "defender", "players": ps})
            return {"games": [{"id": game, "map": {"name": MAP, "bounds": {"min": {"x": -4000, "y": -4000}, "max": {"x": 4000, "y": 4000}}}, "teams": teams}]}

        def say(s: float, kind: str, actor: dict | None = None, target: dict | None = None, st: dict | None = None) -> str:
            self.ids += 1
            i = f"e{self.ids}"
            out.append({"occurredAt": stamp(s), "events": [{"id": i, "type": kind, "actor": actor or {}, "target": target or {}, "seriesState": st}]})
            return i

        for n in range(1, rounds + 1):
            attack = a if n <= rounds // 2 else b
            hold = b if attack == a else a
            everyone = people(a) + people(b)
            way = {p: self.walk(0 if p in people(attack) else 2, 30) for p in everyone}
            starter = people(hold)[0]
            if hold == HABIT:
                way[starter] = [(2200 + self.rng.normal(0, 40), self.rng.normal(0, 40)) for _ in range(30)]
            say(-20, "round-started-freezetime", {"state": {"sequenceNumber": n}}, st=state(attack=attack))
            for team in (a, b):
                caster = people(team)[0]
                spot = TRAP if team == HABIT and self.rng.random() < 0.9 else tuple(self.rng.choice([-2200, 2200], 2) + self.rng.normal(0, 200, 2))
                spot = tuple(float(v) for v in spot)
                e = say(
                    -8,
                    "player-used-ability",
                    {"id": caster, "state": {"game": {"position": {"x": spot[0], "y": spot[1]}}}},
                    {"id": "trapwire"},
                    state(attack=attack),
                )
                aims.append(
                    {
                        "in_grid": True,
                        "grid_event_id": e,
                        "quality": "ok",
                        "interpolated": {"position": {"x": spot[0], "y": spot[1], "z": 0}, "view": {"x": 0.0, "y": 1.0, "z": 0.0}},
                    }
                )
            say(0, "round-ended-freezetime", st=state({p: w[0] for p, w in way.items()}, attack))
            dead = people(hold)[4]
            for s in range(1, 28):
                here = {p: w[s] for p, w in way.items()}
                if s == 9:
                    k = people(attack)[1]
                    say(s, "player-killed-player", {"id": k, "state": {"game": {"position": dict(zip("xy", here[k]))}}, "stateDelta": {"round": {"weaponKills": {"vandal": 1}}}},
                        {"id": dead, "state": {"game": {"position": dict(zip("xy", here[dead]))}}}, state(here, attack))  # fmt: skip
                else:
                    say(s, "player-damaged-player", {"id": everyone[0]}, {"id": everyone[1]}, state(here, attack))
            won = attack if self.rng.random() < 0.5 else hold
            if won == attack:
                site = SPOTS["A Site"] if self.rng.random() < 0.5 else SPOTS["B Site"]
                planter = people(attack)[2]
                say(
                    27.5,
                    "player-completed-plantBomb",
                    {"id": planter, "state": {"game": {"position": dict(zip("xy", site))}}},
                    st=state({p: w[27] for p, w in way.items()}, attack),
                )
            say(
                28 if won == hold else 45,
                "team-won-round",
                {"id": won, "stateDelta": {"round": {"winType": "opponentEliminated" if won == hold else "bombExploded"}}},
                st=state(attack=attack),
            )
            score[won] += 1
            t += timedelta(seconds=100)
        self.write(self.folder / "val" / f"events_{name}_grid.jsonl.zst", out)
        self.write(self.folder / "val-ability-supplements" / f"{name}.jsonl.zst", aims)
        self.series.append({"series_id": name, "event": "Made-up Cup", "stage": "Group", "scheduled_start": start.isoformat().replace("+00:00", "Z")})
        self.games.append({
            "title": "val", "series_id": name, "game_id": game, "game_number": 1, "map": MAP, "session": 1, "session_valid": "True",
            "team1_id": a, "team1_name": TEAMS[a], "team1_score": score[a], "team2_id": b, "team2_name": TEAMS[b], "team2_score": score[b],
        })  # fmt: skip

    def write(self, path: Path, lines: list[dict]) -> None:
        path.write_bytes(zstandard.compress(b"".join(json.dumps(x).encode() + b"\n" for x in lines)))

    def tables(self) -> None:
        for path, rows in ((self.folder / "val" / "series.csv", self.series), (self.folder / "meta" / "games.csv", self.games)):
            with open(path, "w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, rows[0])
                w.writeheader()
                w.writerows(rows)


def league(folder: Path) -> Path:
    m = Maker(folder)
    n = 0
    for day in range(12):  # everybody plays; team 7 plays every week
        order = [str(i) for i in range(1, 9)]
        m.rng.shuffle(order)
        for k in range(0, 8, 2):
            m.match(f"{1000 + n}", str(order[k]), str(order[k + 1]), day * 7)
            n += 1
    m.tables()
    return folder
