"""The darkroom on this computer: develops any team on demand and keeps the pencil marks.

It listens only on this machine, because the match data may not leave it. There is no login for the same reason.
"""

from __future__ import annotations

import json
import re
import sqlite3
import threading
import uuid
from collections import Counter
from contextlib import closing
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from . import check, floor, index, league, roll
from .paths import CACHE, HERE

DAY = re.compile(r"^(\d{4}-\d{2}-\d{2})?$")
NAME = re.compile(r"^[a-z0-9._-]{1,120}$")

SCHEMA = """
create table if not exists roll (
  id text primary key, team_id text not null, team text not null, map text not null,
  cut text not null default '', since text not null default '', rounds integer not null,
  made text not null default current_timestamp
);
create table if not exists mark (
  roll text primary key, kept text not null default '[]', crossed text not null default '[]',
  notes text not null default '', changed text not null default current_timestamp
);
"""


class Order(BaseModel):
    team: Annotated[str, Field(pattern=r"^\d{1,9}$")]
    map: Annotated[str, Field(pattern=r"^[a-z]{3,20}$")]
    cut: str = ""
    since: str = ""

    @field_validator("cut", "since")
    @classmethod
    def day(cls, v: str) -> str:
        if not DAY.match(v):
            raise ValueError("a day looks like 2026-07-20")
        if v:
            roll.when(v)  # refuses days that do not exist
        return v


class Marks(BaseModel):
    kept: Annotated[list[Annotated[str, Field(max_length=200)]], Field(max_length=200)] = []
    crossed: Annotated[list[Annotated[str, Field(max_length=60)]], Field(max_length=2000)] = []
    notes: Annotated[str, Field(max_length=5000)] = ""


class Shelf:
    """Finished rolls and marks: files next to a small SQLite database."""

    def __init__(self, folder: Path):
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        with closing(self.open()) as db, db:
            db.executescript(SCHEMA)

    def open(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.folder / "table.db", timeout=10)
        db.row_factory = sqlite3.Row
        return db

    def file(self, name: str) -> Path:
        return self.folder / f"{name}.lxr.gz"

    def rolls(self) -> list[dict]:
        with closing(self.open()) as db:
            rows = db.execute("select id, team, map, cut, since, rounds from roll order by made desc, rowid desc").fetchall()
        return [dict(r) for r in rows if self.file(r["id"]).exists()]

    def put(self, name: str, order: Order, team: str, rounds: int, data: bytes) -> dict:
        with self.lock:
            part = self.file(name).with_suffix(".part")
            part.write_bytes(data)
            part.replace(self.file(name))
            with closing(self.open()) as db, db:
                db.execute(
                    "insert into roll (id, team_id, team, map, cut, since, rounds) values (?, ?, ?, ?, ?, ?, ?) "
                    "on conflict(id) do update set rounds = excluded.rounds, made = current_timestamp",
                    (name, order.team, team, order.map, order.cut, order.since, rounds),
                )
        return {"id": name, "team": team, "map": order.map, "cut": order.cut, "since": order.since, "rounds": rounds}

    def marks(self, name: str) -> dict:
        with closing(self.open()) as db:
            r = db.execute("select kept, crossed, notes from mark where roll = ?", (name,)).fetchone()
        return {"kept": json.loads(r["kept"]), "crossed": json.loads(r["crossed"]), "notes": r["notes"]} if r else Marks().model_dump()

    def mark(self, name: str, m: Marks) -> None:
        with self.lock, closing(self.open()) as db, db:
            db.execute(
                "insert into mark (roll, kept, crossed, notes) values (?, ?, ?, ?) on conflict(roll) do update set "
                "kept = excluded.kept, crossed = excluded.crossed, notes = excluded.notes, changed = current_timestamp",
                (name, json.dumps(m.kept), json.dumps(m.crossed), m.notes),
            )


def app(folder: Path | None = None, viewer: Path | None = None) -> FastAPI:
    shelf = Shelf(folder or CACHE / "rolls")
    jobs: dict[str, dict] = {}
    busy = threading.Lock()  # one roll at a time: two would only slow each other down
    api = FastAPI(title="Long Exposure", docs_url="/api/docs", openapi_url="/api/openapi.json")
    api.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])

    def known(name: str) -> str:
        if not NAME.match(name):
            raise HTTPException(400, "This is not the name of a roll.")
        return name

    @api.get("/api/shelf")
    def rolls() -> dict:
        return {"rolls": shelf.rolls(), "check": json.loads(check.FILE.read_text())}

    @api.get("/api/teams")
    def teams() -> list[dict]:
        ready = {m for m in floor.maps() if league.path(m).exists()}
        out = []
        for t in index.teams().values():
            maps = {m: n for m, n in t["maps"].items() if m in ready}
            if maps:
                out.append({"id": t["id"], "name": t["name"], "series": t["series"], "last": t["last"][:10], "maps": maps})
        twice = {n for n, k in Counter(t["name"].strip().lower() for t in out).items() if k > 1}
        for t in out:
            if t["name"].strip().lower() in twice:  # a new team under an old name
                t["name"] = f"{t['name'].strip()} ({t['last'][:4]})"
        return sorted(out, key=lambda t: (-t["series"], t["name"]))

    @api.get("/api/rolls/{name}")
    def film(name: str) -> Response:
        path = shelf.file(known(name))
        if not path.exists():
            raise HTTPException(404, "This roll is no longer on the shelf. Develop it again.")
        return FileResponse(path, media_type="application/octet-stream")

    @api.get("/api/floors/{map_}")
    def picture(map_: str) -> Response:
        if map_ not in floor.maps():
            raise HTTPException(404, "There is no drawing of this map.")
        return Response(floor.drawing(map_), media_type="image/webp", headers={"cache-control": "max-age=86400"})

    def work(job: dict, order: Order, team: str, name: str) -> None:
        try:
            with busy:
                data = roll.make(order.team, order.map, order.cut or None, order.since or None, lambda what: job.update(tell=what))
                head = json.loads(data[8 : 8 + int.from_bytes(data[4:8], "little")])
                job["roll"] = shelf.put(name, order, team, len(head["rounds"]), roll.squeeze(data))
            job["state"] = "done"
        except LookupError as e:
            job.update(state="failed", error=str(e.args[0]) if e.args else "There are no such rounds.")
        except Exception as e:
            job.update(state="failed", error=f"The darkroom had a problem: {e}")

    @api.post("/api/rolls", status_code=202)
    def develop(order: Order) -> dict:
        team = index.teams().get(order.team)
        if not team:
            raise HTTPException(404, "This team is not in the data.")
        if order.map not in floor.maps() or not league.path(order.map).exists():
            raise HTTPException(404, "There is no drawing of this map yet: too few rounds were played on it, or the darkroom is not prepared.")
        words = [team["name"], order.map, order.since, order.cut]
        name = re.sub(r"[^a-z0-9]+", "-", " ".join(w for w in words if w).lower()).strip("-")[:100] + f"-{order.team}"
        job = {"state": "running", "tell": "Waiting for the darkroom"}
        key = uuid.uuid4().hex
        jobs[key] = job
        while len(jobs) > 50:
            jobs.pop(next(iter(jobs)))
        threading.Thread(target=work, args=(job, order, team["name"], name), daemon=True).start()
        return {"job": key}

    @api.get("/api/jobs/{key}")
    def job(key: str) -> dict:
        if key not in jobs:
            raise HTTPException(404, "The darkroom does not know this order. Was it started again?")
        return jobs[key]

    @api.get("/api/marks/{name}")
    def marks(name: str) -> dict:
        return shelf.marks(known(name))

    @api.put("/api/marks/{name}", status_code=204)
    def mark(name: str, m: Marks) -> Response:
        shelf.mark(known(name), m)
        return Response(status_code=204)

    pages = viewer or HERE / "viewer" / "dist"
    if pages.exists():
        api.mount("/", StaticFiles(directory=pages, html=True))
    return api


def run(port: int) -> None:
    import uvicorn

    if not (HERE / "viewer" / "dist").exists():
        print("The viewer is not built yet: cd viewer && npm install && npm run build")
    print(f"Long Exposure is on http://127.0.0.1:{port}")
    uvicorn.run(app(), host="127.0.0.1", port=port, log_level="warning")
