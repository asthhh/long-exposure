"""From the feed to rounds, maps and paths."""

from __future__ import annotations

import numpy as np

from darkroom import feed, floor, index, tracks

from . import made


def first(world):
    name = next(iter(index.matches()))
    return index.matches()[name], feed.load(index.cached(name))


def test_rounds_have_the_right_teams_sides_and_winners(world):
    match, s = first(world)
    assert len(s.rounds) == 20
    assert s.rounds["number"].tolist() == list(range(1, 21))
    assert s.rounds["attack"].tolist() == [0] * 10 + [1] * 10
    won = tuple(int((s.rounds["winner"] == t).sum()) for t in (0, 1))
    assert won == match.scores[0]
    assert s.rounds["score"][0].tolist() == [0, 0]
    assert s.rounds["score"][-1].sum() == 19


def test_time_starts_when_the_barriers_drop(world):
    _, s = first(world)
    r = s.rounds[0]
    a, b = r["snaps"]
    assert s.snap_t[a] == 0
    assert (np.diff(s.snap_t[a:b]) > 0).all()
    casts = s.casts[r["casts"][0] : r["casts"][1]]
    assert (casts["t"] < 0).all() and (casts["phase"] == feed.BUY).all() and casts["exact"].all()
    assert r["end"] in (28, 45)
    assert np.isnan(r["plant"]) == (r["win"] == feed.WIN.index("opponentEliminated"))


def test_the_dead_are_no_longer_seen(world):
    _, s = first(world)
    r = s.rounds[0]
    a, b = r["snaps"]
    kill = s.kills[r["kills"][0]]
    alive = (s.snap_alive[a:b] >> kill["victim"]) & 1
    assert alive[s.snap_t[a:b] < kill["t"]].all()
    assert not alive[s.snap_t[a:b] > kill["t"]].any()


def test_a_stray_position_does_not_break_the_file():
    assert feed.whole((-50_000.4, 12.6)) == (-32000, 13)


def test_the_map_is_drawn_from_footsteps_only(world):
    f = floor.load(made.MAP)
    assert f.inside([made.SPOTS["A Site"], made.SPOTS["B Main"]]).all()
    assert not f.inside([(0, 0), (500, -500)]).any(), "nobody ever stood in the block"
    assert f.names[int(f.zone_of((2200, 2000)))] == "A Site"
    assert f.names[int(f.zone_of((-2100, 100)))] == "Attacker spawn"


def test_rounds_from_another_map_do_not_fit(world):
    f = floor.load(made.MAP)
    here = np.array([made.SPOTS["A Site"]] * 50)
    assert f.fits(here)
    assert not f.fits(np.zeros((50, 2)))


def test_nobody_walks_through_the_block(world):
    way = tracks.ways(made.MAP)
    a, b = np.array([[2200.0, 0.0]]), np.array([[-2200.0, 300.0]])
    assert not way.clear(a, b)[0]
    line = way.find(a, b)[0]
    assert np.allclose(line[0], a[0]) and np.allclose(line[-1], b[0])
    assert (np.abs(line).max(1) > made.INNER - 100).all()


def test_paths_have_four_frames_a_second_and_end_with_the_player(world):
    _, s = first(world)
    xy, flag = tracks.tracks(s, s.rounds[:1], made.MAP)[0]
    r = s.rounds[0]
    assert len(xy) == int(r["end"] / tracks.STEP) + 1
    victim = s.kills[r["kills"][0]]["victim"]
    alive = flag[:, victim] & tracks.ALIVE
    assert alive[0] and not alive[-1]
    a, b = r["snaps"]
    at = int(5 / tracks.STEP)
    seen = s.snap_xy[a:b][np.searchsorted(s.snap_t[a:b], 5)]
    assert np.abs(xy[at] - seen).max() <= 1, "a sighting is never moved"


def test_an_empty_choice_gives_no_paths(world):
    _, s = first(world)
    assert tracks.tracks(s, s.rounds[:0], made.MAP) == []
