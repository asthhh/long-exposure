"""A roll of film: all rounds of one team on one map, ready for the viewer.

One file holds a JSON header and a few flat arrays. Habits are found in the rounds before the cut; the first match after
it stays in the roll, so the coach (and the judge) can see which habits came back.
"""

from __future__ import annotations

import gzip
import json
from datetime import UTC, datetime

import numpy as np

from . import check, feed, floor, habits, index, league, spots, tracks
from .league import OUT, SECONDS

MAGIC = b"LXR1"
SHUTTERS = (0, 2, 5, 10, 20)  # seconds of light in one picture; the viewer adds B, everything since the start


def when(day: str | None) -> float | None:
    if not day:
        return None
    t = datetime.fromisoformat(day)
    return (t if t.tzinfo else t.replace(tzinfo=UTC)).timestamp()


def presence(own: np.ndarray, end: np.ndarray, zones: int) -> np.ndarray:
    """Share of rounds with somebody in a room: shutter × second × zone. The same counting as in the viewer."""
    here = np.zeros((len(own), SECONDS, zones), bool)
    for p in range(own.shape[1]):
        r, t = np.nonzero(own[:, p] != OUT)
        here[r, t, own[r, p, t]] = True
    runs = end[:, None] > np.arange(SECONDS)[None]
    out = np.zeros((len(SHUTTERS) + 1, SECONDS, zones), "f4")
    many = np.maximum(runs.sum(0), 1)
    out[-1] = (np.logical_or.accumulate(here, 1) & runs[:, :, None]).sum(0) / many[:, None]
    for i, w in enumerate(SHUTTERS):
        lit = here.copy()
        for back in range(1, w + 1):
            lit[:, back:] |= here[:, :-back]
        out[i] = (lit & runs[:, :, None]).sum(0) / many[:, None]
    return out


def pack(head: dict, arrays: dict[str, np.ndarray]) -> bytes:
    at, plan, body = 0, {}, []
    for name, a in arrays.items():
        a = np.ascontiguousarray(a)
        raw = a.tobytes()
        plan[name] = {"type": a.dtype.str.lstrip("<|"), "shape": a.shape, "at": at}
        raw += b"\0" * (-len(raw) % 4)
        body.append(raw)
        at += len(raw)
    text = json.dumps({**head, "arrays": plan}, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    return MAGIC + len(text).to_bytes(4, "little") + text + b"".join(body)


def make(team: str, map_: str, cut: str | None = None, since: str | None = None, tell=lambda *_: None) -> bytes:
    """Develops a roll. `cut` is the day of the match to prepare for; `since` leaves older matches out."""
    l, f = league.load(map_), floor.load(map_)
    t = int(team)
    rows = l.rows
    until, first = when(cut) or np.inf, when(since) or 0.0
    benches = [habits.Bench(l, side) for side in (0, 1)]
    tell("Looking for habits")

    ours = np.flatnonzero((rows["team"] == t).any(1))
    if not len(ours):
        raise LookupError(f"{index.teams().get(team, {}).get('name', team)} never played {map_} in this data")
    later = ours[rows["at"][ours] >= until]
    then = later[rows["series"][later] == rows["series"][later[np.argmin(rows["at"][later])]]] if len(later) else later
    known = ours[(rows["at"][ours] < until) & (rows["at"][ours] >= first)]
    pivot = then[0] if len(then) else known[np.argmax(rows["at"][known])] if len(known) else None
    if pivot is None:
        raise LookupError("No rounds in this span of time")
    side_at = 0 if rows["team"][pivot][0] == t else 1
    five = frozenset(rows["player"][pivot][side_at * 5 : side_at * 5 + 5].tolist())

    found, keep = [], []
    for side, b in enumerate(benches):
        before = check.before(b, t, until, five, first)
        now = then[rows["team"][then][:, side] == t]
        keep += [before, now]
        for h in habits.merge(b.find(t, before)):
            yes, asked = b.ask(h, np.concatenate([before, now]))
            found.append((h, yes, asked))
    keep = np.unique(np.concatenate(keep))
    if not len(keep):
        raise LookupError("No rounds with this line-up")
    keep = keep[np.argsort(rows["at"][keep], kind="stable")]
    place = {int(r): i for i, r in enumerate(keep)}

    tell("Filling the gaps between sightings")
    names: dict[int, str] = {}
    abilities: dict[str, int] = {}
    weapons: dict[str, int] = {}
    rounds, frames, flags, casts, kills = [None] * len(keep), [None] * len(keep), [None] * len(keep), [], []
    for m in dict.fromkeys(rows["series"][keep].tolist()):
        s = feed.load(index.cached(str(m)))
        match = index.matches()[str(m)]
        for g in s.games:
            names.update({int(p): n for p, n in zip(g.players, g.names)})
        mine = [int(k) for k in keep if rows["series"][k] == m]
        for k, (xy, flag) in zip(mine, tracks.tracks(s, s.rounds[rows["round"][mine]], map_)):
            r, src = rows[k], s.rounds[rows["round"][k]]
            g = s.games[src["game"]]
            side = 0 if r["team"][0] == t else 1
            o = league.order(int(src["attack"]))
            if side:  # the team of the roll comes first
                o = np.r_[o[5:], o[:5]]
            back = np.argsort(o)
            i = place[k]
            frames[i], flags[i] = xy[:, o], flag[:, o]
            c = s.casts[src["casts"][0] : src["casts"][1]]
            for x in c:
                a = s.abilities[x["ability"]]
                casts.append((i, back[x["slot"]], abilities.setdefault(a, len(abilities)), x["phase"], round(float(x["t"]), 2),
                              x["xyz"][0], x["xyz"][1], x["view"][0], x["view"][1], x["view"][2]))  # fmt: skip
            for x in s.kills[src["kills"][0] : src["kills"][1]]:
                w = s.weapons[x["weapon"]] if x["weapon"] < len(s.weapons) else ""
                kills.append((i, back[x["killer"]] if x["killer"] >= 0 else -1, back[x["victim"]] if x["victim"] >= 0 else -1,
                              weapons.setdefault(w, len(weapons)), round(float(x["t"]), 2), *x["from"], *x["to"]))  # fmt: skip
            worth = r["worth"] if side == 0 else r["worth"][::-1]
            order = np.r_[0:5, 5:10] if side == 0 else np.r_[5:10, 0:5]
            rounds[i] = {
                "match": str(m), "day": match.start[:10], "against": next((n for q, n in match.teams if int(q) != t), ""),
                "game": int(r["game"]) + 1, "number": int(r["number"]), "side": side, "won": bool(r["won"]) == (side == 0),
                "lead": int(r["lead"]) * (1 if side == 0 else -1), "how": feed.WIN[src["win"]], "end": round(float(r["end"]), 2),
                "plant": None if np.isnan(r["plant"]) else round(float(r["plant"]), 2), "site": chr(r["site"]) if r["site"] else "",
                "plantAt": [int(v) for v in src["plant_xy"]] if r["site"] else None,
                "players": [int(p) for p in r["player"][order]], "agents": [l.agents[a] for a in r["agent"][order]],
                "operator": np.flatnonzero(r["operator"][order]).tolist(), "worth": [int(v) for v in worth],
                "after": bool(len(then) and k in then),
            }  # fmt: skip

    tell("Packing the film")
    count = np.array([len(x) for x in frames])
    start = np.r_[0, np.cumsum(count)]
    for i, r in enumerate(rounds):
        r["frames"] = [int(start[i]), int(start[i + 1])]
    pos = np.concatenate(frames)
    step = pos.copy()
    step[1:] -= pos[:-1]
    for a in start[:-1]:
        step[a] = pos[a]
    zone = l.zone[keep]
    zone = np.stack([z if r["side"] == 0 else np.r_[z[5:], z[:5]] for z, r in zip(zone, rounds)])
    cast = np.array(casts, "f4").reshape(-1, 10)
    lands = np.zeros((len(cast), 2), "f4")
    for a, j in abilities.items():
        on = cast[:, 2] == j
        lands[on] = spots.lands(f, cast[on, 5:7], cast[on, 7:10], a)
    dens = l.density
    top = float(dens.max())
    others = [rows[(rows["team"][:, side] != t)] for side in (0, 1)]
    rate = np.stack([presence(l.zone[rows["team"][:, side] != t][:, side * 5 : side * 5 + 5], others[side]["end"], len(f.names)) for side in (0, 1)])
    people = sorted({p for r in rounds for p in r["players"][:5]}, key=lambda p: -sum(p in r["players"][:5] for r in rounds))
    info = index.teams()[team]
    head = {
        "team": {"id": team, "name": info["name"]}, "map": map_, "cut": cut, "since": since,
        "floor": {"top": f.top, "left": f.left, "span": f.span, "cells": len(f.walk), "points": f.points,
                  "zones": [{"name": n, "site": s_, "at": [int(v) for v in xy]} for n, s_, xy in zip(f.names, f.site, f.spots)]},
        "players": [{"id": p, "name": names.get(p, str(p))} for p in people],
        "others": {str(p): n for p, n in names.items() if p not in people and any(p in r["players"] for r in rounds)},
        "abilities": list(abilities), "weapons": list(weapons), "rounds": rounds,
        "habits": [
            {
                "kind": h.kind, "side": h.side, "zone": h.zone, "at": list(h.at), "time": list(h.time), "many": h.many,
                "player": h.player or None, "agent": h.agent, "ability": h.ability, "look": list(h.look),
                "n": h.n, "N": h.N, "league": round(h.league, 4), "leagueRounds": h.league_rounds, "pull": habits.RULES[h.kind].pull,
                "yes": sorted(place[int(x)] for x in yes), "asked": sorted(place[int(x)] for x in asked),
            }
            for h, yes, asked in found
        ],
        "league": {"rounds": [len(o) for o in others], "teams": len(np.unique(rows["team"])) - 1, "densityTop": top, "bin": league.BIN},
        "step": tracks.STEP, "shutters": list(SHUTTERS),
    }  # fmt: skip
    return pack(head, {
        "step": step.astype("<i2"), "flag": np.concatenate(flags), "zone": zone, "cast": cast.astype("<f4"), "lands": np.round(lands).astype("<i2"),
        "kill": np.array(kills, "<f4").reshape(-1, 9), "rooms": f.near, "walk": f.walk.astype("u1"),
        "rate": np.round(rate * 255).astype("u1"), "density": np.round(np.sqrt(dens / top) * 255).astype("u1"),
    })  # fmt: skip


def squeeze(data: bytes) -> bytes:
    return gzip.compress(data, 9, mtime=0)
