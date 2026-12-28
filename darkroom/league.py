"""Every round of every team on one map, in one table. League averages and the check on new matches read from it.

Attackers always come first (columns 0–4), defenders second (5–9).
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from . import feed, floor, index, tracks
from .paths import CACHE

SECONDS = 146  # a round is looked at once a second
OUT = 255  # dead, or the round is over
COARSE = 4  # cells of the floor along one cell of the density
BIN = 5  # seconds in one bin of the density

ROW = np.dtype(
    [
        ("series", "i4"), ("game", "u1"), ("round", "u2"), ("number", "u1"), ("at", "f8"),
        ("team", "i4", 2),  # attackers, defenders
        ("player", "i4", 10), ("agent", "u1", 10), ("operator", "?", 10), ("worth", "u2", 2),
        ("end", "f4"), ("plant", "f4"), ("site", "u1"),  # the letter of the bomb site, 0 without a plant
        ("won", "?"),  # by the attackers
        ("lead", "i1"),  # of the attackers, before the round
        ("first", "f4"), ("first_by", "i1"), ("first_on", "i1"), ("first_from", "i2", 2), ("first_to", "i2", 2),
    ]
)  # fmt: skip
CAST = np.dtype([("row", "u4"), ("who", "u1"), ("ability", "u1"), ("t", "f4"), ("phase", "u1"), ("xy", "i2", 2), ("view", "f4", 3)])


@dataclass
class League:
    map: str
    rows: np.ndarray
    zone: np.ndarray  # u1, rounds × 10 × SECONDS
    casts: np.ndarray
    density: np.ndarray  # f4, side × bin × cell × cell: players per round
    agents: list[str]
    abilities: list[str]


def order(attack: int) -> np.ndarray:
    """Slots of the feed in the order attackers, defenders."""
    return np.r_[0:5, 5:10] if attack == 0 else np.r_[5:10, 0:5]


def letter(f: floor.Floor, xy) -> int:
    """The bomb site next to a planted bomb."""
    at = [k for k, n in enumerate(f.names) if n.endswith(" Site")]
    far = np.linalg.norm(f.spots[at] - np.asarray(xy, "f8"), axis=1)
    return ord(f.site[at[int(far.argmin())]])


def read(map_: str) -> League:
    f = floor.load(map_)
    rows, zones, casts = [], [], []
    agents: dict[str, int] = {}
    abilities: dict[str, int] = {}
    n = len(f.walk) // COARSE + 1
    density = np.zeros((2, SECONDS // BIN + 1, n, n), "f8")
    for m in index.matches().values():
        if map_ not in m.maps or not index.cached(m.id).exists():
            continue
        s = feed.load(index.cached(m.id))
        for k, g in enumerate(s.games):
            if g.map != map_:
                continue
            pick = np.flatnonzero(s.rounds["game"] == k)
            for j, (xy, flags) in zip(pick, tracks.tracks(s, s.rounds[pick], map_)):
                r = s.rounds[j]
                alive = (flags & tracks.ALIVE).astype(bool)
                if len(xy) < 2 or not f.fits(xy[alive]):
                    continue
                o = order(int(r["attack"]))
                back = np.argsort(o)
                z = np.where(alive, f.zone_of(xy), OUT)[::4][:SECONDS, o]
                line = np.full((10, SECONDS), OUT, "u1")
                line[:, : len(z)] = z.T
                row = np.zeros((), ROW)
                a = int(r["attack"])
                row["series"], row["game"], row["round"], row["number"], row["at"] = m.id, k, j, r["number"], r["at"]
                row["team"] = int(g.teams[a]), int(g.teams[1 - a])
                row["player"] = [int(g.players[i]) for i in o]
                row["agent"] = [agents.setdefault(g.agents[i], len(agents)) for i in o]
                row["operator"] = [s.weapons[r["weapon"][i]] == "operator" for i in o]
                row["worth"] = r["loadout"][o[:5]].sum(), r["loadout"][o[5:]].sum()
                row["end"], row["plant"], row["won"] = r["end"], r["plant"], r["winner"] == a
                row["lead"] = int(r["score"][a]) - int(r["score"][1 - a])
                if not np.isnan(r["plant"]):
                    row["site"] = letter(f, r["plant_xy"])
                ks = s.kills[r["kills"][0] : r["kills"][1]]
                ks = ks[(ks["killer"] >= 0) & (ks["victim"] >= 0)]
                row["first"], row["first_by"], row["first_on"] = np.nan, -1, -1
                if len(ks):
                    row["first"], row["first_by"], row["first_on"] = ks[0]["t"], back[ks[0]["killer"]], back[ks[0]["victim"]]
                    row["first_from"], row["first_to"] = ks[0]["from"], ks[0]["to"]
                cs = s.casts[r["casts"][0] : r["casts"][1]]
                c = np.zeros(len(cs), CAST)
                c["row"], c["who"], c["t"], c["phase"] = len(rows), back[cs["slot"]], cs["t"], cs["phase"]
                c["ability"] = [abilities.setdefault(s.abilities[i], len(abilities)) for i in cs["ability"]]
                c["xy"], c["view"] = cs["xyz"][:, :2], cs["view"]
                rows.append(row)
                zones.append(line)
                casts.append(c)
                cell = np.stack(f.cell(xy[:, o]), -1) // COARSE
                when = np.minimum((np.arange(len(xy)) * tracks.STEP / BIN).astype(int), SECONDS // BIN)
                for side in (0, 1):
                    on = alive[:, o[side * 5 : side * 5 + 5]]
                    c5 = cell[:, side * 5 : side * 5 + 5]
                    t5 = np.repeat(when[:, None], 5, 1)
                    np.add.at(density[side], (t5[on], c5[on][:, 0], c5[on][:, 1]), 1)
    rows = np.array(rows, ROW)
    reach = np.array([(rows["end"] >= b * BIN).sum() for b in range(density.shape[1])])
    density /= np.maximum(reach, 1)[None, :, None, None] * BIN / tracks.STEP
    return League(map_, rows, np.array(zones, "u1").reshape(-1, 10, SECONDS), np.concatenate(casts) if casts else np.zeros(0, CAST),
                  density.astype("f4"), list(agents), list(abilities))  # fmt: skip


def path(map_: str):
    return CACHE / "league" / f"{map_}.npz"


def save(l: League) -> None:
    path(l.map).parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path(l.map), rows=l.rows, zone=l.zone, casts=l.casts, density=l.density, agents=l.agents, abilities=l.abilities)


@lru_cache(maxsize=3)
def load(map_: str) -> League:
    with np.load(path(map_)) as z:
        return League(map_, z["rows"], z["zone"], z["casts"], z["density"], [str(a) for a in z["agents"]], [str(a) for a in z["abilities"]])
