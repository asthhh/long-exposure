"""Habits, the league, and whether the check is honest."""

from __future__ import annotations

import numpy as np
import pytest

from darkroom import check, floor, habits, league, spots

from . import made


@pytest.fixture(scope="module")
def bench(world):
    return habits.Bench(league.load(made.MAP), habits.DEFENCE)


def rounds_of(bench, team):
    return np.flatnonzero(bench.team == int(team))


def test_the_trap_of_team_seven_is_found(bench):
    mine = rounds_of(bench, made.HABIT)
    found = bench.find(int(made.HABIT), mine)
    trap = next(h for h in found if h.kind == "setup")
    assert trap.ability == "trapwire" and trap.agent == "cypher" and trap.zone == "A Main"
    assert trap.player == int(made.people(made.HABIT)[0])
    assert trap.N == len(mine)
    assert 0.8 < trap.rate <= 1
    assert trap.league < 0.1
    assert trap.league < trap.expect < trap.rate


def test_the_post_of_its_player_is_found(bench):
    found = bench.find(int(made.HABIT), rounds_of(bench, made.HABIT))
    assert any(h.kind == "post" and h.zone == "A Main" and h.time[0] == 10 for h in found)


def test_the_league_does_not_contain_the_team_itself(bench):
    h = next(h for h in bench.find(int(made.HABIT), rounds_of(bench, made.HABIT)) if h.kind == "setup")
    assert h.league_rounds == len(bench.team) - len(rounds_of(bench, made.HABIT))


def test_an_average_team_has_no_setup_habit(bench):
    for team in ("1", "2", "3"):
        assert not [h for h in bench.find(int(team), rounds_of(bench, team)) if h.kind == "setup"]


def test_few_rounds_make_no_habit(bench):
    assert bench.find(int(made.HABIT), rounds_of(bench, made.HABIT)[: habits.ENOUGH - 1]) == []


def test_the_same_question_can_be_asked_of_other_rounds(bench):
    mine = rounds_of(bench, made.HABIT)
    h = next(h for h in bench.find(int(made.HABIT), mine[:20]) if h.kind == "setup")
    yes, asked = bench.ask(h, mine[20:])
    assert set(yes) <= set(asked) == set(mine[20:])
    assert len(yes) / len(asked) > 0.7
    others = rounds_of(bench, "2")
    assert len(bench.ask(h, others)[0]) < 0.3 * len(others)


def test_expect_lies_between_the_team_and_the_league():
    assert habits.expect(9, 12, 0.2, 10) == pytest.approx((9 + 2) / 22)
    assert habits.expect(0, 0, 0.3, 10) == pytest.approx(0.3)
    assert habits.expect(900, 1000, 0.2, 10) == pytest.approx(0.893, abs=0.001)


def test_the_check_finds_the_pull_that_made_the_data():
    rng = np.random.default_rng(4)
    true = 12.0
    lg = rng.uniform(0.1, 0.6, 6000)
    p = rng.beta(true * lg, true * (1 - lg))
    N, M = np.full(6000, 24), np.full(6000, 12)
    k = check.pull(rng.binomial(N, p), N, lg, rng.binomial(M, p), M)
    assert 9 < k < 16


def test_merge_keeps_one_line_for_one_room(bench):
    found = habits.merge(bench.find(int(made.HABIT), rounds_of(bench, made.HABIT)))
    rooms = [h.zone for h in found if h.kind == "place"]
    assert len(rooms) == len(set(rooms))


def test_a_thing_lies_where_the_aim_meets_the_wall_or_the_ground(world):
    f = floor.load(made.MAP)
    at = np.array([[2200.0, 0.0]])
    wall = spots.lands(f, at, np.array([[-1.0, 0.0, 0.0]]), "trapwire")[0]
    assert made.INNER - 150 < wall[0] < made.INNER + 250, "the block stops it"
    ground = spots.lands(f, at, np.array([[0.0, 0.8, -0.6]]), "trapwire")[0]
    assert ground[1] == pytest.approx(spots.EYE * 0.8 / 0.6, abs=spots.STEP)
