"""The film file and the server that hands it out."""

from __future__ import annotations

import gzip
import json
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

from darkroom import index, roll, server

from . import made


def unpack(data: bytes) -> tuple[dict, dict[str, np.ndarray]]:
    assert data[:4] == roll.MAGIC
    size = int.from_bytes(data[4:8], "little")
    head = json.loads(data[8 : 8 + size])
    out = {}
    for name, p in head["arrays"].items():
        n = int(np.prod(p["shape"]))
        out[name] = np.frombuffer(data, "<" + p["type"], n, 8 + size + p["at"]).reshape(p["shape"])
    return head, out


def test_a_roll_holds_the_rounds_before_the_cut_and_the_next_match(film):
    head, arrays = unpack(film)
    days = {(r["day"], r["after"]) for r in head["rounds"]}
    assert all((day < "2026-03-10") != after for day, after in days)
    assert len({r["match"] for r in head["rounds"] if r["after"]}) == 1
    assert {r["side"] for r in head["rounds"]} == {0, 1}
    assert arrays["zone"].shape[0] == len(head["rounds"])
    assert arrays["flag"].shape == (head["rounds"][-1]["frames"][1], 10)


def test_paths_survive_the_packing(film):
    head, arrays = unpack(film)
    f = head["floor"]
    for r in head["rounds"][:3]:
        a, b = r["frames"]
        xy = np.cumsum(arrays["step"][a:b].astype(int), 0)
        on = arrays["flag"][a:b] & 1 > 0
        assert (np.abs(xy[on]).max(1) > made.INNER - 260).all()
        assert (xy[on][:, 0] < f["top"]).all()


def test_the_team_of_the_roll_comes_first(film):
    head, _ = unpack(film)
    ours = {int(p) for p in made.people(made.HABIT)}
    assert all(set(r["players"][:5]) == ours for r in head["rounds"])


def test_habits_count_only_what_was_known(film):
    head, _ = unpack(film)
    assert head["habits"]
    after = {i for i, r in enumerate(head["rounds"]) if r["after"]}
    for h in head["habits"]:
        assert h["n"] == len(set(h["yes"]) - after)
        assert h["N"] == len(set(h["asked"]) - after)
        assert set(h["yes"]) <= set(h["asked"])


def test_presence_counts_rooms_in_a_window():
    own = np.full((2, 1, roll.SECONDS), roll.OUT, "u1")
    own[0, 0, :4] = [0, 1, 1, 1]
    own[1, 0, :4] = [1, 1, 1, 1]
    rate = roll.presence(own, np.array([9.0, 9.0]), 2)
    assert rate[0, 0].tolist() == [0.5, 0.5]
    assert rate[1, 2].tolist() == [0.5, 1.0], "two seconds of light still see the first room"
    assert rate[-1, 8].tolist() == [0.5, 1.0], "B sees everything since the start"


def test_an_unknown_wish_is_refused_with_a_reason(world):
    with pytest.raises(LookupError, match="No rounds"):
        roll.make(made.HABIT, made.MAP, since="2030-01-01")


@pytest.fixture()
def client(world, tmp_path):
    return TestClient(server.app(tmp_path / "rolls", tmp_path / "none"))


def wait(client, job: str) -> dict:
    for _ in range(200):
        s = client.get(f"/api/jobs/{job}").json()
        if s["state"] != "running":
            return s
        time.sleep(0.05)
    raise AssertionError("the darkroom never finished")


def test_a_roll_can_be_ordered_and_fetched(client):
    assert client.get("/api/shelf").json()["rolls"] == []
    team = next(t for t in client.get("/api/teams").json() if t["id"] == made.HABIT)
    assert team["maps"] == {made.MAP: 12}
    r = client.post("/api/rolls", json={"team": made.HABIT, "map": made.MAP, "cut": "2026-03-10"})
    assert r.status_code == 202
    s = wait(client, r.json()["job"])
    assert s["state"] == "done"
    data = gzip.decompress(client.get(f"/api/rolls/{s['roll']['id']}").content)
    assert unpack(data)[0]["team"]["name"] == "Team 7"
    assert [x["id"] for x in client.get("/api/shelf").json()["rolls"]] == [s["roll"]["id"]]
    assert client.get(f"/api/floors/{made.MAP}").headers["content-type"] == "image/webp"


def test_an_order_without_rounds_fails_with_a_sentence(client):
    r = client.post("/api/rolls", json={"team": made.HABIT, "map": made.MAP, "since": "2030-01-01"})
    s = wait(client, r.json()["job"])
    assert s == {"state": "failed", "tell": s["tell"], "error": "No rounds in this span of time"}


@pytest.mark.parametrize(
    ("order", "code"),
    [
        ({"team": "999", "map": made.MAP}, 404),
        ({"team": made.HABIT, "map": "nowhere"}, 404),
        ({"team": "7; drop table roll", "map": made.MAP}, 422),
        ({"team": made.HABIT, "map": "../../etc"}, 422),
        ({"team": made.HABIT, "map": made.MAP, "cut": "2026-02-31"}, 422),
        ({"team": made.HABIT, "map": made.MAP, "cut": "yesterday"}, 422),
    ],
)
def test_wrong_orders_are_refused(client, order, code):
    assert client.post("/api/rolls", json=order).status_code == code


def test_marks_stay(client, tmp_path):
    marks = {"kept": ["setup.1.A Main"], "crossed": ["1003.1.4"], "notes": "Wait for the trap."}
    assert client.get("/api/marks/some-roll").json() == {"kept": [], "crossed": [], "notes": ""}
    assert client.put("/api/marks/some-roll", json=marks).status_code == 204
    again = TestClient(server.app(tmp_path / "rolls", tmp_path / "none"))
    assert again.get("/api/marks/some-roll").json() == marks


def test_only_this_computer_is_answered(client):
    assert client.get("/api/shelf", headers={"host": "evil.example"}).status_code == 400
    assert client.get("/api/rolls/..%2F..%2Fsecret").status_code in (400, 404)
    assert client.put("/api/marks/x", json={"notes": "n" * 6000}).status_code == 422


def test_teams_with_the_same_name_can_be_told_apart(world, monkeypatch, tmp_path):
    twins = {i: {**t, "name": "Twins" if i in ("1", "2") else t["name"], "last": f"202{i}-05-01T00:00:00Z"} for i, t in index.teams().items()}
    monkeypatch.setattr(index, "teams", lambda: twins)
    names = [t["name"] for t in TestClient(server.app(tmp_path / "r", tmp_path / "none")).get("/api/teams").json()]
    assert len(names) == len(set(names))
    assert "Twins (2021)" in names
