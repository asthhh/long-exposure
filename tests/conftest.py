from __future__ import annotations

import pytest

from darkroom import callouts, check, floor, habits, index, league, paths, roll, tracks

from . import made


@pytest.fixture(scope="session")
def world(tmp_path_factory):
    """A made-up league, read and prepared by the real code."""
    root = tmp_path_factory.mktemp("made")
    data, cache, shared = made.league(root / "data"), root / "cache", root / "shared"
    shared.mkdir()
    patch = pytest.MonkeyPatch()
    for module in (paths, index, league):
        patch.setattr(module, "CACHE", cache)
    for module in (paths, floor, habits, check):
        patch.setattr(module, "SHARED", shared)
    patch.setattr(paths, "DATA", data)
    patch.setattr(check, "FILE", shared / "check.json")
    patch.setitem(callouts.RAW, made.MAP, made.NAMES)
    for cached in (index.matches, index.teams, floor.load, league.load, tracks.ways):
        cached.cache_clear()
    for s in index.matches():
        index._read(s)
    floor.save(floor.draw(made.MAP))
    league.save(league.read(made.MAP))
    lines = check.run(made.MAP)
    check.save(lines, len(league.load(made.MAP).rows))
    yield root
    patch.undo()
    for cached in (index.matches, index.teams, floor.load, league.load, tracks.ways):
        cached.cache_clear()


@pytest.fixture(scope="session")
def film(world):
    return roll.make(made.HABIT, made.MAP, "2026-03-10")
