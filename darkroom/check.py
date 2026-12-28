"""Do habits last? For every match of every team, the habits known before it are compared with the match itself.

The pull towards the league (see `habits.py`) is measured on the matches of 2025 and tested on those of 2026.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

import numpy as np

from . import floor, league
from .habits import ENOUGH, RULES, SAME, Bench, expect
from .paths import SHARED

NEXT = 5  # rounds in the match at least
NEW = datetime(2026, 1, 1, tzinfo=UTC).timestamp()
FILE = SHARED / "check.json"


def before(bench: Bench, team: int, at: float, players: frozenset, since: float = 0.0) -> np.ndarray:
    """Rounds of this team before a moment, with nearly the same line-up."""
    r = bench.l.rows
    rows = np.flatnonzero((bench.team == team) & (r["at"] < at) & (r["at"] >= since))
    same = np.array([len(players & frozenset(p)) >= SAME for p in bench.player[rows].tolist()], bool)
    return rows[same] if len(rows) else rows


def run(map_: str) -> list[tuple]:
    """(kind, new, n, N, league, yes in the next match, asked in the next match)"""
    l = league.load(map_)
    out = []
    for side in (0, 1):
        b = Bench(l, side)
        for team in np.unique(b.team):
            mine = np.flatnonzero(b.team == team)
            series = l.rows["series"][mine]
            for s in np.unique(series):
                now = mine[series == s]
                if len(now) < NEXT:
                    continue
                at = float(l.rows["at"][now].min())
                known = before(b, team, at, frozenset(b.player[now[0]].tolist()))
                if len(known) < ENOUGH:
                    continue
                for h in b.find(team, known):
                    yes, asked = b.ask(h, now)
                    if len(asked) >= (3 if h.kind == "operator" else NEXT):
                        out.append((h.kind, at > NEW, h.n, h.N, h.league, len(yes), len(asked), h.ability, side))
    return out


def pull(n, N, lg, m, M) -> float:
    """The pull that would have been right most often: the smallest log loss over the rounds that came next."""
    best = (np.inf, 0.0)
    for k in np.exp(np.linspace(0, np.log(400), 100)):
        e = np.clip(expect(n, N, lg, k), 0.005, 0.995)
        best = min(best, (float(-(m * np.log(e) + (M - m) * np.log(1 - e)).sum()), float(k)))
    return best[1]


def summary(lines: list[tuple]) -> dict:
    out = {}
    for kind in RULES:
        a = np.array([x[1:7] for x in lines if x[0] == kind], "f8")
        if len(a) < 40:
            continue
        old, new = a[a[:, 0] == 0], a[a[:, 0] == 1]
        k = pull(*old[:, 1:].T)
        said = expect(new[:, 1], new[:, 2], new[:, 3], k)
        # rounds of one match hang together, so the error comes from whole habits drawn again
        rng = np.random.default_rng(1)
        pick = rng.integers(0, len(new), (2000, len(new)))
        came = new[pick, 4].sum(1) / new[pick, 5].sum(1)
        out[kind] = {
            "pull": round(k, 1), "learned_from": len(old), "tested_on": len(new),
            "looked_like": round(float((new[:, 1] / new[:, 2]).mean()), 3), "said": round(float(said.mean()), 3),
            "came": round(float(new[:, 4].sum() / new[:, 5].sum()), 3),
            "came_low": round(float(np.percentile(came, 2.5)), 3), "came_high": round(float(np.percentile(came, 97.5)), 3),
            "league": round(float(new[:, 3].mean()), 3),
        }  # fmt: skip
    return out


def save(lines: list[tuple], rounds: int) -> dict:
    result = {"rounds": rounds, "looked_at": len(lines), "kinds": summary(lines)}
    FILE.write_text(json.dumps(result, indent=1) + "\n")
    return result


def maps() -> list[str]:
    return [m for m in floor.maps() if league.path(m).exists()]
