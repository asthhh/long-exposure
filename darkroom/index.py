"""The index of all series, and the cache of the ones that have been read."""

from __future__ import annotations

import csv
import multiprocessing as mp
import os
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from functools import lru_cache

from . import feed
from .paths import CACHE, need_data


@dataclass(frozen=True)
class Match:
    """A line of val/series.csv with the teams of meta/games.csv."""

    id: str
    event: str
    stage: str
    start: str  # ISO, UTC
    teams: tuple[tuple[str, str], ...]  # (id, name)
    maps: tuple[str, ...]
    scores: tuple[tuple[int, int], ...]
    valid: bool


@lru_cache(maxsize=1)
def matches() -> dict[str, Match]:
    root = need_data()
    games: dict[str, list[dict]] = {}
    with open(root / "meta" / "games.csv", newline="", encoding="utf-8") as f:
        for g in csv.DictReader(f):
            if g["title"] == "val":
                games.setdefault(g["series_id"], []).append(g)
    out = {}
    with open(root / "val" / "series.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            gs = sorted(games.get(r["series_id"], []), key=lambda g: (g["session"], int(g["game_number"])))
            if not gs:
                continue
            a = gs[0]
            out[r["series_id"]] = Match(
                r["series_id"], r["event"], r["stage"], r["scheduled_start"],
                ((a["team1_id"], a["team1_name"]), (a["team2_id"], a["team2_name"])),
                tuple(g["map"] for g in gs),
                tuple((int(float(g["team1_score"] or 0)), int(float(g["team2_score"] or 0))) for g in gs),
                all(g["session_valid"] == "True" for g in gs),
            )  # fmt: skip
    return dict(sorted(out.items(), key=lambda kv: kv[1].start))


@lru_cache(maxsize=1)
def teams() -> dict[str, dict]:
    """Every team by id: its latest name, how many series, and when it was last seen."""
    out: dict[str, dict] = {}
    for m in matches().values():
        for i, name in m.teams:
            t = out.setdefault(i, {"id": i, "name": name, "series": 0, "maps": Counter(), "last": ""})
            t["series"] += 1
            t["maps"].update(m.maps)
            t["name"], t["last"] = name, m.start
    return out


def cached(series: str):
    return CACHE / "series" / f"{series}.npz"


def _read(series: str) -> tuple[str, int, Counter]:
    s, seen = feed.read(series, need_data())
    feed.save(s, cached(series))
    return series, len(s.rounds), seen


def develop(series: Iterable[str], tell: Callable[[int, int, str], None] = lambda *_: None) -> Counter:
    """Reads the series that are not in the cache yet, on all cores."""
    todo = [s for s in dict.fromkeys(series) if not cached(s).exists()]
    seen: Counter = Counter()
    if not todo:
        return seen
    with mp.get_context("spawn").Pool(min(len(todo), os.cpu_count() or 1)) as pool:
        for n, (s, _, c) in enumerate(pool.imap_unordered(_read, todo), 1):
            seen.update(c)
            tell(n, len(todo), s)
    return seen
