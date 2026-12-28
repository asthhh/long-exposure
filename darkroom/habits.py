"""What a team does again and again, against what everybody does, and how much of it to expect next time.

A habit is a yes/no question asked of every round, for example "does edith stand in A Long when the barriers drop?".
Three numbers belong to it: how often the answer was yes (n of N), how often it is yes for all other teams on the same
map and side (the league), and what to expect in the next match. The last one is the team's own rate pulled towards the
league. How strongly it has to be pulled was measured on matches that came later, one number for each kind of habit:
see `check.py`.

`find` is used for the coach and for the check, so the check tests what the coach reads.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field, replace

import numpy as np

from . import floor
from .league import OUT, League
from .paths import SHARED

ATTACK, DEFENCE = 0, 1
SAME = 4  # players of the line-up that have to be the same
ENOUGH = 10  # rounds: below this nothing is called a habit
NEAR = 300.0  # units (3 m): the same spot
SAME_WAY = np.cos(np.radians(20))  # the same direction of the aim
EARLY = 25.0  # seconds: utility in the opening

#: Things that stay where they are put, before the barriers drop.
PLACED = {
    "trapwire", "spycam", "cyber-cage", "turret", "alarmbot", "nanoswarm", "shear", "razorvine", "trademark",
    "sonic-sensor", "barrier-mesh", "toxic-screen", "poison-cloud", "gatecrash", "barrier-orb",
    "interceptor", "crosscut", "chokehold",
}  # fmt: skip
#: Aimed on a map or from above. The data knows when they are used, but not where they land, so they make no habit.
FROM_ABOVE = {"sky-smoke", "ruse", "stars", "gravity-well", "nova-pulse", "nebula-dissipate", "orbital-strike", "guided-salvo", "armageddon"}
#: Not worth a line: movement, reloads, and things that carry no place.
PLAIN = {
    "tailwind", "updraft", "high-gear", "light-speed", "refract", "headhunter", "double-tap", "devour",
    "healing-orb", "blast-pack", "regrowth", "stim-beacon", "fakeout", "shrouded-step", "not-dead-yet", "pick-me-up",
}  # fmt: skip


@dataclass(frozen=True)
class Rule:
    """When a kind of question is called a habit, and how strongly it is pulled towards the league."""

    rate: float  # at least this often
    lift: float  # and at least this much above the league
    pull: float  # rounds of the average team that are mixed in; measured by check.py


RULES = {
    "setup": Rule(0.40, 0.20, 10.0),
    "lineup": Rule(0.30, 0.20, 10.0),
    "post": Rule(0.45, 0.20, 15.0),
    "place": Rule(0.50, 0.20, 34.0),
    "empty": Rule(0.80, 0.20, 34.0),
    "operator": Rule(0.40, 0.20, 80.0),
    "site": Rule(0.45, 0.12, 80.0),
    "duel": Rule(0.30, 0.15, 80.0),
}
if (SHARED / "check.json").exists():
    for _kind, _seen in json.loads((SHARED / "check.json").read_text())["kinds"].items():
        RULES[_kind] = replace(RULES[_kind], pull=_seen["pull"])


@dataclass
class Habit:
    kind: str
    side: int
    zone: str
    at: tuple[int, int]  # where on the map
    time: tuple[float, float]  # seconds around the barrier drop
    n: int
    N: int
    league: float
    league_rounds: int
    player: int = 0
    agent: str = ""
    ability: str = ""
    many: int = 1
    look: tuple[float, float] = (0.0, 0.0)
    test: tuple = field(default=(), repr=False)  # enough to ask the same question of other rounds

    @property
    def rate(self) -> float:
        return self.n / max(self.N, 1)

    @property
    def expect(self) -> float:
        return float(expect(self.n, self.N, self.league, RULES[self.kind].pull))


def expect(n, N, league, pull: float):
    """The team's rate, pulled towards the league as if `pull` rounds of the average team had been seen as well."""
    return (np.asarray(n) + pull * np.asarray(league)) / (np.asarray(N) + pull)


class Bench:
    """All questions about one map and side. Building it once makes asking cheap."""

    def __init__(self, l: League, side: int):
        self.l, self.side, self.f = l, side, floor.load(l.map)
        r = l.rows
        s = slice(side * 5, side * 5 + 5)
        self.team = r["team"][:, side]
        self.player, self.agent, self.zone = r["player"][:, s], r["agent"][:, s], l.zone[:, s]
        self.zones = len(self.f.names)
        c = l.casts[np.isin(l.casts["who"], np.arange(side * 5, side * 5 + 5))]
        c = c[(c["t"] < EARLY) & (c["phase"] < 2)]
        self.casts = {}
        for a in np.unique(c["ability"]):
            name = l.abilities[a]
            if name in PLAIN or name in FROM_ABOVE:
                continue
            for kind in ("setup", "lineup"):
                if kind == "setup" and name not in PLACED:
                    continue
                d = c[(c["ability"] == a) & ((c["phase"] == 0) == (kind == "setup"))]
                if len(d) >= 40:
                    who = d["who"] - side * 5
                    agent = int(np.bincount(self.agent[d["row"], who]).argmax())
                    d = d[self.agent[d["row"], who] == agent]
                    self.casts[kind, name] = (agent, d["row"].astype(int), d["xy"].astype("f8"), d["view"], d["t"])
        self.plays = {a: (self.agent == a).any(1) for a in range(len(l.agents))}

        # the answers that need no search: places, empty places, Operator, sites, first duels
        self.fixed: list[tuple] = []  # (kind, zone, time, many, yes, asked)
        for t in (1, 10, 20):
            z = self.zone[:, :, t]
            here = (z[:, :, None] == np.arange(self.zones)[None, None]).sum(1)
            ok = (r["end"] > t) & (z != OUT).any(1)
            for q in range(self.zones):
                for many in (1, 2):
                    self.fixed.append(("place", q, t, many, here[:, q] >= many, ok))
                self.fixed.append(("empty", q, t, 1, here[:, q] == 0, ok & (z != OUT).sum(1).__ge__(4)))
        gun = r["operator"][:, s]
        holder = gun.argmax(1)
        for t in (1, 10, 20):
            z = self.zone[np.arange(len(r)), holder, t]
            ok = gun.any(1) & (z != OUT)
            for q in range(self.zones):
                self.fixed.append(("operator", q, t, 1, z == q, ok))
        if side == ATTACK:
            ok = r["site"] > 0
            for c_ in sorted(set(r["site"][ok].tolist())):
                q = self.f.names.index(f"{chr(c_)} Site")
                self.fixed.append(("site", q, 40, 1, r["site"] == c_, ok))
        ours = (r["first_by"] // 5) == side
        z = self.f.zone_of(np.where(ours[:, None], r["first_from"], r["first_to"]))
        ok = (r["first"] < EARLY) & (r["first_by"] >= 0)
        for q in range(self.zones):
            self.fixed.append(("duel", q, 12, 1, z == q, ok))
        self.yes = np.stack([x[4] & x[5] for x in self.fixed], 1)
        self.ok = np.stack([x[5] for x in self.fixed], 1)
        self.sum_yes, self.sum_ok = self.yes.sum(0), self.ok.sum(0)

    def near(self, key, at, look, rows: np.ndarray | None = None) -> np.ndarray:
        """Rounds in which this ability was used at this spot (for lineups also in this direction)."""
        _, row, xy, view, _ = self.casts[key]
        hit = ((xy - at) ** 2).sum(1) < NEAR**2
        if key[0] == "lineup":
            hit &= view[:, 0] * look[0] + view[:, 1] * look[1] > SAME_WAY * np.maximum(np.hypot(view[:, 0], view[:, 1]), 1e-6)
        got = np.unique(row[hit])
        return got if rows is None else got[np.isin(got, rows)]

    def find(self, team: int, rows: np.ndarray) -> list[Habit]:
        """Everything that is called a habit in these rounds of this team."""
        out: list[Habit] = []
        if len(rows) < ENOUGH:
            return out
        mine = self.team == team
        name = self.f.names

        # places, Operator, sites, duels
        n, N = self.yes[rows].sum(0), self.ok[rows].sum(0)
        rest = self.sum_ok - self.ok[mine].sum(0)
        league = (self.sum_yes - self.yes[mine].sum(0)) / np.maximum(rest, 1)
        rate = n / np.maximum(N, 1)
        for i, (kind, q, t, many, _, _) in enumerate(self.fixed):
            rule = RULES[kind]
            if N[i] >= (8 if kind == "operator" else ENOUGH) and rest[i] >= 100 and rate[i] >= rule.rate and rate[i] - league[i] >= rule.lift:
                at = tuple(int(v) for v in self.f.spots[q])
                out.append(Habit(kind, self.side, name[q], at, (t, t), int(n[i]), int(N[i]), float(league[i]), int(rest[i]), many=many, test=("fixed", i)))

        # posts of single players, compared with everybody else on the same agent
        pl, ag = self.player[rows], self.agent[rows]
        for p, a in {(int(x), int(y)) for x, y in zip(pl.ravel(), ag.ravel())}:
            at_ = (pl == p) & (ag == a)
            if at_.any(1).sum() < ENOUGH:
                continue
            others = (self.agent == a) & ~mine[:, None]
            for t in (1, 10):
                z = self.zone[rows][:, :, t][at_]
                z = z[z != OUT]
                if len(z) < ENOUGH:
                    continue
                count = np.bincount(z, minlength=self.zones)
                q = int(count.argmax())
                lz = self.zone[:, :, t][others]
                lz = lz[lz != OUT]
                if len(lz) < 100:
                    continue
                lg = float((lz == q).mean())
                if count[q] / len(z) >= RULES["post"].rate and count[q] / len(z) - lg >= RULES["post"].lift:
                    out.append(Habit("post", self.side, name[q], tuple(int(v) for v in self.f.spots[q]), (t, t), int(count[q]), len(z), lg, len(lz),
                                     player=p, agent=self.l.agents[a], test=("post", p, a, t, q)))  # fmt: skip

        # utility at the same spot
        inside = np.zeros(len(self.team), bool)
        inside[rows] = True
        for key, (agent, row, xy, view, when) in self.casts.items():
            plays = self.plays[agent]
            asked = int(plays[rows].sum())
            others = int((plays & ~mine).sum())
            if asked < ENOUGH or others < 100:
                continue
            own = inside[row]
            X, Q, V, T = xy[own], row[own], view[own], when[own]
            left = np.ones(len(X), bool)
            rule = RULES[key[0]]
            if len(X) < asked * rule.rate:
                continue
            close = ((X[:, None] - X[None]) ** 2).sum(2) < NEAR**2
            if key[0] == "lineup":
                flat = V[:, :2] / np.maximum(np.hypot(V[:, 0], V[:, 1]), 1e-6)[:, None]
                close &= flat @ flat.T > SAME_WAY
            for _ in range(4):
                if not left.any():
                    break
                counts = [len(set(Q[close[j] & left].tolist())) if left[j] else 0 for j in range(len(X))]
                j = int(np.argmax(counts))
                if counts[j] < asked * rule.rate:
                    break
                group = close[j] & left
                left &= ~group
                at = X[group].mean(0)
                look = V[group][:, :2].mean(0)
                look = look / max(float(np.hypot(*look)), 1e-6)
                got = self.near(key, at, look)
                hits = int(inside[got].sum())
                lg = float((~mine[got]).sum() / others)
                if hits / asked >= rule.rate and hits / asked - lg >= rule.lift:
                    p = self.player[Q[group]][self.agent[Q[group]] == agent]
                    ps, pc = np.unique(p, return_counts=True)
                    out.append(Habit(key[0], self.side, name[int(self.f.zone_of(at))], (int(at[0]), int(at[1])),
                                     tuple(np.percentile(T[group], [10, 90]).round(1).tolist()), hits, asked, lg, others,
                                     player=int(ps[pc.argmax()]), agent=self.l.agents[agent], ability=key[1],
                                     look=(round(float(look[0]), 3), round(float(look[1]), 3)), test=("cast", key, tuple(at), tuple(look), agent)))  # fmt: skip
        return out

    def ask(self, h: Habit, rows: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """The same question for other rounds: (rounds with yes, rounds where it could be asked)."""
        what = h.test
        if what[0] == "fixed":
            return rows[self.yes[rows, what[1]]], rows[self.ok[rows, what[1]]]
        if what[0] == "post":
            _, p, a, t, q = what
            on = (self.player[rows] == p) & (self.agent[rows] == a) & (self.zone[rows][:, :, t] != OUT)
            asked = rows[on.any(1)]
            return rows[(on & (self.zone[rows][:, :, t] == q)).any(1)], asked
        _, key, at, look, agent = what
        asked = rows[self.plays[agent][rows]]
        return self.near(key, np.array(at), look, asked), asked


def merge(found: list[Habit]) -> list[Habit]:
    """One line for one thing: of several questions about the same place, the one that says most stays."""
    out: list[Habit] = []
    for h in sorted(found, key=lambda h: h.league - h.expect):
        twin = False
        for g in out:
            if g.kind == h.kind == "empty" or g.kind == h.kind == "place":
                twin |= g.zone == h.zone
            elif g.kind == h.kind == "post":
                twin |= g.player == h.player and g.zone == h.zone and g.agent == h.agent
            elif g.kind == h.kind == "operator":
                twin |= g.zone == h.zone
        if not twin:
            out.append(h)
    return out
