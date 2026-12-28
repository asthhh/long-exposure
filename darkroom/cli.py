"""python -m darkroom …"""

from __future__ import annotations

import argparse
import json
import multiprocessing as mp
import sys
import time
from pathlib import Path

from . import check, floor, habits, index, league, roll
from .paths import CACHE, HERE


def bar(n: int, of: int, what: str) -> None:
    sys.stderr.write(f"\r{n}/{of} {what}   " + ("\n" if n == of else ""))
    sys.stderr.flush()


def _draw(m: str) -> str:
    first = floor.draw(m)
    if first.points < floor.ENOUGH:
        return f"{m} left out: {first.points} sightings do not make a map"
    floor.save(floor.draw(m, first))  # the second time without rounds that belong to another map
    return m


def _league(m: str) -> str:
    league.save(league.read(m))
    return m


def on_all_cores(work, items: list[str]) -> None:
    with mp.get_context("spawn").Pool() as pool:
        for n, m in enumerate(pool.imap_unordered(work, items), 1):
            bar(n, len(items), m)


def prepare(floors: bool = False) -> None:
    """Everything the viewer needs, once: about twenty minutes on two cores."""
    index.develop(index.matches(), bar)
    played = sorted({m for s in index.matches().values() for m in s.maps})
    if floors:
        on_all_cores(_draw, played)
    on_all_cores(_league, [m for m in played if not league.path(m).exists() and (floor.SHARED / f"floor-{m}.npz").exists()])


def measure() -> dict:
    lines, rounds = [], 0
    for m in check.maps():
        lines += check.run(m)
        rounds += len(league.load(m).rows)
    return check.save(lines, rounds)


def who(name: str) -> str:
    """A team id from an id or a part of the name."""
    all_ = index.teams()
    if name in all_:
        return name
    hits = sorted((t for t in all_.values() if name.lower() in t["name"].lower()), key=lambda t: -t["series"])
    if not hits:
        raise SystemExit(f"No team is called {name!r}")
    if len(hits) > 1 and hits[0]["name"].lower() != name.lower():
        print("Taking", hits[0]["name"], "- also found:", ", ".join(f"{t['name']} ({t['id']})" for t in hits[1:5]), file=sys.stderr)
    return hits[0]["id"]


def table(team: str, map_: str, cut: str | None, since: str | None) -> None:
    head = json.loads(_head(roll.make(team, map_, cut, since)))
    names = {p["id"]: p["name"] for p in head["players"]}
    said = seen = asked = 0
    for side in (0, 1):
        print(f"\n{head['team']['name']}, {map_}, {'attack' if side == 0 else 'defence'}")
        for h in (h for h in head["habits"] if h["side"] == side):
            e = habits.expect(h["n"], h["N"], h["league"], h["pull"])
            what = " ".join(str(x) for x in (names.get(h["player"], ""), h["agent"], h["ability"], h["zone"]) if x)
            after = [i for i in h["asked"] if head["rounds"][i]["after"]]
            yes = sum(i in h["yes"] for i in after)
            came = f"   then {yes} of {len(after)}" if after else ""
            said, seen, asked = said + e * len(after), seen + yes, asked + len(after)
            print(f"  {h['kind']:9}{what:48}{h['n']:3} of {h['N']:3}  league {h['league']:4.0%}  expect {e:4.0%}{came}")
    if asked:
        print(f"\nIn the match itself: expected {said:.0f} of {asked}, came {seen}")


def _head(data: bytes) -> bytes:
    return data[8 : 8 + int.from_bytes(data[4:8], "little")]


def excerpt(wanted: list[str], out: Path) -> None:
    """Rolls for the demo without a server: team:map:cut:since …"""
    out.mkdir(parents=True, exist_ok=True)
    rolls = []
    for w in wanted:
        team, map_, cut, since = (w.split(":") + ["", ""])[:4]
        data = roll.make(who(team), map_, cut or None, since or None)
        head = json.loads(_head(data))
        name = f"{head['team']['name'].lower().replace(' ', '-')}-{map_}"
        (out / f"{name}.lxr.gz").write_bytes(roll.squeeze(data))
        (out / f"{map_}.webp").write_bytes(floor.drawing(map_))
        rolls.append({"id": name, "team": head["team"]["name"], "map": map_, "cut": cut, "since": since, "rounds": len(head["rounds"])})
        print(name, len(head["rounds"]), "rounds", (out / f"{name}.lxr.gz").stat().st_size // 1024, "KB")
    (out / "index.json").write_text(json.dumps({"rolls": rolls, "check": json.loads(check.FILE.read_text())}, indent=1))


def main() -> None:
    p = argparse.ArgumentParser(prog="darkroom", description="Long exposures of VALORANT teams.")
    sub = p.add_subparsers(dest="job", required=True)
    a = sub.add_parser("prepare", help="read all series and build the league tables (once, about twenty minutes)")
    a.add_argument("--floors", action="store_true", help="also draw the maps again")
    sub.add_parser("check", help="measure how many habits come back in later matches")
    for name, text in (("habits", "print the habits of a team"), ("serve", "open the viewer on this computer")):
        a = sub.add_parser(name, help=text)
        if name == "habits":
            a.add_argument("team")
            a.add_argument("map")
            a.add_argument("--cut", help="day of the match to prepare for, for example 2026-07-20")
            a.add_argument("--since")
        else:
            a.add_argument("--port", type=int, default=8017)
    a = sub.add_parser("excerpt", help="write rolls for the demo: team:map:cut:since …")
    a.add_argument("rolls", nargs="+")
    a.add_argument("--out", type=Path, default=HERE / "viewer" / "public" / "rolls")
    a = p.parse_args()
    t = time.time()
    if a.job == "prepare":
        prepare(a.floors)
        print(f"Ready in {time.time() - t:.0f} s. The tables are in {CACHE}.")
    elif a.job == "check":
        r = measure()
        print(f"{r['rounds']} rounds, {r['looked_at']} habits compared with the next match")
        for k, v in r["kinds"].items():
            print(
                f"  {k:9} looked like {v['looked_like']:4.0%}  said {v['said']:4.0%}  came {v['came']:4.0%}  league {v['league']:4.0%}  ({v['tested_on']} habits)"
            )
    elif a.job == "habits":
        table(who(a.team), a.map, a.cut, a.since)
    elif a.job == "excerpt":
        excerpt(a.rolls, a.out)
    elif a.job == "serve":
        from .server import run

        run(a.port)


if __name__ == "__main__":
    main()
