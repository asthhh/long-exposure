"""Reads one GRID series file and keeps what a scouting picture needs.

The feed repeats the positions of all ten players in every event, so a round can be rebuilt from about seventy
snapshots. One series is read in one pass, line by line, and becomes a few flat arrays.
"""

from __future__ import annotations

import io
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import numpy as np
import orjson
import zstandard

BUY, LIVE, POST = 0, 1, 2
WIN = ["", "opponentEliminated", "bombExploded", "bombDefused", "timeExpired"]

ROUND = np.dtype(
    [
        ("game", "u1"),  # index into Series.games
        ("number", "u1"),
        ("attack", "u1"),  # 0 or 1: which team of the game attacks
        ("winner", "u1"),
        ("win", "u1"),  # index into WIN
        ("score", "u1", 2),  # before the round, in the order of the teams
        ("end", "f4"),  # seconds after the barriers drop
        ("plant", "f4"),  # seconds, or nan
        ("plant_xy", "i2", 2),
        ("planter", "i1"),  # slot, or -1
        ("snaps", "i4", 2),  # from, to
        ("casts", "i4", 2),
        ("kills", "i4", 2),
        ("loadout", "u2", 10),
        ("weapon", "u1", 10),  # index into Series.weapons: the best gun in the bag when the barriers drop
        ("at", "f8"),  # unix time of the barrier drop
    ]
)
CAST = np.dtype(
    [
        ("t", "f4"),
        ("slot", "u1"),
        ("ability", "u2"),  # index into Series.abilities
        ("phase", "u1"),
        ("xyz", "i2", 3),
        ("view", "f4", 3),
        ("exact", "?"),  # True when the supplement knows position and aim at the moment of the cast
    ]
)
KILL = np.dtype([("t", "f4"), ("killer", "i1"), ("victim", "i1"), ("weapon", "u1"), ("from", "i2", 2), ("to", "i2", 2)])


@dataclass
class Game:
    id: str
    map: str
    bounds: tuple[float, float, float, float]
    teams: list[str]  # two ids
    team_names: list[str]
    players: list[str]  # ten ids: five of team 0, five of team 1
    names: list[str]
    agents: list[str]


@dataclass
class Series:
    id: str
    games: list[Game] = field(default_factory=list)
    abilities: list[str] = field(default_factory=list)
    weapons: list[str] = field(default_factory=lambda: [""])
    rounds: np.ndarray = field(default_factory=lambda: np.zeros(0, ROUND))
    snap_t: np.ndarray = field(default_factory=lambda: np.zeros(0, "f4"))
    snap_xy: np.ndarray = field(default_factory=lambda: np.zeros((0, 10, 2), "i2"))
    snap_alive: np.ndarray = field(default_factory=lambda: np.zeros(0, "u2"))
    casts: np.ndarray = field(default_factory=lambda: np.zeros(0, CAST))
    kills: np.ndarray = field(default_factory=lambda: np.zeros(0, KILL))


def lines(path: Path) -> Iterator[bytes]:
    with open(path, "rb") as f:
        yield from io.BufferedReader(zstandard.ZstdDecompressor().stream_reader(f), 1 << 20)


def whole(p) -> tuple[int, ...]:
    """Coordinates as small integers. A few feeds put a player fifty thousand units away for a moment."""
    return tuple(int(min(32000, max(-32000, round(v)))) for v in p)


def clock(stamp: str) -> float:
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()


# The most expensive gun says what a player means to do in a round. Unknown items count as nothing.
PRICE = {
    "operator": 4700, "odin": 3200, "vandal": 2900, "phantom": 2900, "outlaw": 2400, "guardian": 2250,
    "bulldog": 2050, "judge": 1850, "ares": 1600, "spectre": 1600, "stinger": 1100, "marshal": 950,
    "bucky": 850, "bandit": 600, "sheriff": 800, "ghost": 500, "frenzy": 450, "shorty": 300, "classic": 1,
}  # fmt: skip


def aims(path: Path) -> dict[str, dict]:
    """The ability supplement by GRID event id: where a caster stood and looked at the moment of the cast."""
    out = {}
    if not path.exists():
        return out
    for line in lines(path):
        c = orjson.loads(line)
        if not c["in_grid"]:
            continue
        frame = c["interpolated"]
        if c["quality"] == "gap_exceeded":  # the caster died: the frame on the near side of the gap is the true one
            a, b = c["frame_before"], c["frame_after"]
            frame = min((f for f in (a, b) if f), key=lambda f: abs(f["offset_ms"]))
            if abs(frame["offset_ms"]) > 1200:
                continue
        if frame:
            out[c["grid_event_id"]] = frame
    return out


class _Round:
    """What has been seen of one round so far."""

    def __init__(self, game: str, number: int):
        self.game, self.number = game, number
        self.start = self.end = self.plant = None
        self.score = (0, 0)
        self.attack = self.winner = self.win = 0
        self.plant_xy, self.planter = (0, 0), -1
        self.t: list[float] = []
        self.xy: list[list] = []
        self.alive: list[int] = []
        self.casts: list[tuple] = []
        self.kills: list[tuple] = []
        self.dead: set[int] = set()
        self.loadout = [0] * 10
        self.weapon = [0] * 10


def read(series: str, data: Path) -> tuple[Series, Counter]:
    """One series as arrays, and how often each event type was seen."""
    out, seen = Series(series), Counter()
    aim = aims(data / "val-ability-supplements" / f"{series}.jsonl.zst")
    ability: dict[str, int] = {}
    weapon: dict[str, int] = {"": 0}
    games: dict[str, Game] = {}
    slots: dict[str, dict[str, int]] = {}
    rounds: dict[tuple[str, int], _Round] = {}
    dropped: set[str] = set()
    now: _Round | None = None
    phase = BUY

    def index(book: dict[str, int], name: str) -> int:
        return book.setdefault(name, len(book))

    def place(state: dict) -> tuple[float, float]:
        p = (state.get("game") or {}).get("position") or {"x": 0, "y": 0}
        return p["x"], p["y"]

    for line in lines(data / "val" / f"events_{series}_grid.jsonl.zst"):
        env = orjson.loads(line)
        t = clock(env["occurredAt"])
        for e in env["events"]:
            kind = e["type"]
            seen[kind] += 1
            if kind == "series-!started-game":
                dropped.add(e["target"]["id"])
                now = None
                continue
            state = (e.get("seriesState") or {}).get("games") or []

            if kind == "round-started-freezetime" and state:
                g = state[-1]
                now = _Round(g["id"], int(e["actor"]["state"]["sequenceNumber"]))
                rounds[now.game, now.number] = now  # a round that is played again takes the place of the first try
                phase = BUY
                if now.game not in games:
                    b = (g.get("map") or {}).get("bounds") or {"min": {"x": 0, "y": 0}, "max": {"x": 0, "y": 0}}
                    people = [[p for p in t_["players"]][:5] for t_ in g["teams"]]
                    if [len(p) for p in people] != [5, 5]:
                        now = None
                        continue
                    games[now.game] = Game(
                        now.game,
                        g["map"]["name"],
                        (b["min"]["x"], b["min"]["y"], b["max"]["x"], b["max"]["y"]),
                        [t_["id"] for t_ in g["teams"]],
                        [t_["name"] for t_ in g["teams"]],
                        [p["id"] for five in people for p in five],
                        [p.get("name", "") for five in people for p in five],
                        [(p.get("character") or {}).get("id", "") for five in people for p in five],
                    )
                    slots[now.game] = {p: i for i, p in enumerate(games[now.game].players)}
            if now is None or now.game not in games:
                continue
            game, slot = games[now.game], slots[now.game]

            if kind == "round-ended-freezetime" and state:
                now.start, phase = t, LIVE
                now.t, now.xy, now.alive = [], [], []
                teams = {t_["id"]: t_ for t_ in state[-1]["teams"]}
                if set(teams) == set(game.teams):
                    now.score = tuple(int(teams[i].get("score") or 0) for i in game.teams)
                    now.attack = 0 if teams[game.teams[0]]["side"] == "attacker" else 1
                    for t_ in teams.values():
                        for p in t_["players"]:
                            i = slot.get(p["id"])
                            if i is None:
                                continue
                            now.loadout[i] = int(p.get("loadoutValue") or 0)
                            bag = [x["id"] for x in (p.get("inventory") or {}).get("items", [])]
                            best = max(bag, key=lambda x: PRICE.get(x, 0), default="")
                            now.weapon[i] = index(weapon, best if PRICE.get(best) else "")

            # everybody's position comes with every event
            if phase == LIVE and state and now.start is not None:
                xy: list = [None] * 10
                for t_ in state[-1].get("teams") or []:
                    for p in t_.get("players") or []:
                        i, q = slot.get(p["id"]), p.get("position")
                        if i is not None and q:
                            xy[i] = whole((q["x"], q["y"]))
                if None not in xy:
                    alive = sum(1 << i for i in range(10) if i not in now.dead)
                    if not now.xy or xy != now.xy[-1] or alive != now.alive[-1]:
                        now.t.append(t)
                        now.xy.append(xy)
                        now.alive.append(alive)

            if kind == "player-used-ability":
                i = slot.get(e["actor"]["id"])
                if i is not None:
                    f = aim.get(e["id"])
                    if f:
                        p, v = f["position"], f["view"]
                        spot, look = (p["x"], p["y"], p["z"]), (v["x"], v["y"], v["z"])
                    else:
                        spot, look = (*place(e["actor"]["state"]), 0), (0.0, 0.0, 0.0)
                    now.casts.append((t, i, index(ability, e["target"]["id"]), phase, spot, look, f is not None))
            elif kind in ("player-killed-player", "player-teamkilled-player", "player-selfkilled-player"):
                a, b = slot.get(e["actor"]["id"], -1), slot.get(e["target"]["id"], -1)
                if b >= 0 and phase != BUY:
                    delta = (e["actor"].get("stateDelta") or {}).get("round") or {}
                    gun = next(iter(delta.get("weaponKills") or {}), "")
                    now.kills.append((t, a, b, index(weapon, gun), place(e["actor"]["state"]), place(e["target"]["state"])))
                    now.dead.add(b)
            elif kind in ("player-revived-player", "player-selfrevived-player"):
                now.dead.discard(slot.get(e["target"]["id"], -1))
            elif kind == "player-completed-plantBomb":
                now.plant, now.plant_xy = t, place(e["actor"]["state"])
                now.planter = slot.get(e["actor"]["id"], -1)
            elif kind == "team-won-round":
                now.end, phase = t, POST
                if e["actor"]["id"] in game.teams:
                    now.winner = game.teams.index(e["actor"]["id"])
                how = ((e["actor"].get("stateDelta") or {}).get("round") or {}).get("winType", "")
                now.win = WIN.index(how) if how in WIN else 0

    out.games = [g for i, g in games.items() if i not in dropped]
    order = {g.id: i for i, g in enumerate(out.games)}
    done = [r for r in rounds.values() if r.game in order and r.start and r.end and len(r.t) > 1]
    done.sort(key=lambda r: (order[r.game], r.number))
    table = np.zeros(len(done), ROUND)
    ts, xys, alives, casts, kills = [], [], [], [], []
    for k, r in enumerate(done):
        row = table[k]
        row["game"], row["number"], row["attack"], row["winner"], row["win"] = order[r.game], r.number, r.attack, r.winner, r.win
        row["score"], row["end"], row["at"] = r.score, r.end - r.start, r.start
        row["plant"] = r.plant - r.start if r.plant else np.nan
        row["plant_xy"], row["planter"] = whole(r.plant_xy), r.planter
        row["loadout"], row["weapon"] = r.loadout, r.weapon
        row["snaps"] = len(ts), len(ts) + len(r.t)
        ts += [x - r.start for x in r.t]
        xys += r.xy
        alives += r.alive
        row["casts"] = len(casts), len(casts) + len(r.casts)
        casts += [(c[0] - r.start, *c[1:4], whole(c[4]), *c[5:]) for c in r.casts]
        row["kills"] = len(kills), len(kills) + len(r.kills)
        kills += [(c[0] - r.start, *c[1:4], whole(c[4]), whole(c[5])) for c in r.kills]
    out.rounds = table
    out.snap_t = np.array(ts, "f4")
    out.snap_xy = np.array(xys, "i2").reshape(-1, 10, 2)
    out.snap_alive = np.array(alives, "u2")
    out.casts, out.kills = np.array(casts, CAST), np.array(kills, KILL)
    out.abilities, out.weapons = list(ability), list(weapon)
    return out, seen


# ---- series files in the cache


def save(s: Series, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    head = orjson.dumps({"id": s.id, "games": [vars(g) for g in s.games], "abilities": s.abilities, "weapons": s.weapons})
    part = path.with_suffix(".part.npz")
    np.savez_compressed(
        part, head=np.frombuffer(head, "u1"), rounds=s.rounds, t=s.snap_t, xy=s.snap_xy, alive=s.snap_alive,
        casts=s.casts, kills=s.kills,
    )  # fmt: skip
    part.rename(path)


def load(path: Path) -> Series:
    with np.load(path) as z:
        head = orjson.loads(z["head"].tobytes())
        games = [Game(**{**g, "bounds": tuple(g["bounds"])}) for g in head["games"]]
        return Series(head["id"], games, head["abilities"], head["weapons"], z["rounds"], z["t"], z["xy"], z["alive"], z["casts"], z["kills"])
