"""Fills the gaps between two sightings, so that all rounds can run at the same time.

A player is seen about once a second. Between two sightings the way is a straight line when nobody would have to walk
through a wall, and otherwise the shortest way on the floor. Steps that are guessed over more than a second and a half
are marked, and the viewer shows them dimmer.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np
from scipy import ndimage
from scipy.sparse.csgraph import dijkstra

from . import floor as floors
from .feed import Series

STEP = 0.25  # seconds between two frames of a track
LONGEST = 145.0  # a round with a late plant
SURE = 1.5  # seconds: a longer gap is a guess
FASTEST = 1100.0  # units a second; a faster step is a teleport
COARSE = 2  # cells of the floor along one cell of the way finder

ALIVE, GUESS = 1, 2


class Ways:
    """Shortest ways on one floor."""

    def __init__(self, f: floors.Floor):
        self.f = f
        n = len(f.walk) // COARSE * COARSE
        small = f.walk[:n, :n].reshape(n // COARSE, COARSE, n // COARSE, COARSE).sum((1, 3)) >= COARSE * COARSE / 2
        self.graph, self.node = floors.graph(small)
        self.graph = self.graph * COARSE
        self.where = np.argwhere(small)
        self.unit = floors.CELL * COARSE
        self.near = ndimage.distance_transform_edt(~small, return_distances=False, return_indices=True)
        self.soft = ndimage.binary_dilation(f.walk, np.ones((3, 3)))

    def nodes(self, xy: np.ndarray) -> np.ndarray:
        n = len(self.node) - 1
        r = np.clip(((self.f.top - xy[:, 0]) / self.unit).astype(int), 0, n)
        c = np.clip(((xy[:, 1] - self.f.left) / self.unit).astype(int), 0, n)
        return self.node[self.near[0][r, c], self.near[1][r, c]]

    def clear(self, a: np.ndarray, b: np.ndarray) -> np.ndarray:
        """Is the straight line from a to b on the floor?"""
        steps = np.linspace(0, 1, 24)[None, :, None]
        r, c = self.f.cell(a[:, None] + (b - a)[:, None] * steps)
        return self.soft[r, c].mean(1) > 0.93

    def find(self, a: np.ndarray, b: np.ndarray) -> list[np.ndarray | None]:
        """The way for every pair, as points; None where there is none."""
        out: list[np.ndarray | None] = [None] * len(a)
        s, g = self.nodes(a), self.nodes(b)
        starts = np.unique(s)
        for first in range(0, len(starts), 256):
            batch = starts[first : first + 256]
            _, back = dijkstra(self.graph, indices=batch, return_predecessors=True, limit=9000)
            row = {n: i for i, n in enumerate(batch)}
            for k in np.flatnonzero(np.isin(s, batch)):
                line, at, prev = [], g[k], back[row[s[k]]]
                while at != s[k] and at >= 0:
                    line.append(at)
                    at = prev[at]
                if at != s[k]:
                    continue
                cells = self.where[line[::-1]] + 0.5
                xy = np.stack([self.f.top - cells[:, 0] * self.unit, self.f.left + cells[:, 1] * self.unit], 1)
                xy = np.concatenate([a[k : k + 1], xy[:-1], b[k : k + 1]])
                if len(xy) > 4:  # the grid makes stairs; nobody walks in stairs
                    pad = np.concatenate([xy[:1].repeat(2, 0), xy, xy[-1:].repeat(2, 0)])
                    even = np.stack([np.convolve(pad[:, d], np.ones(5) / 5, "valid") for d in (0, 1)], 1)
                    even[0], even[-1] = xy[0], xy[-1]
                    xy = even
                out[k] = xy
        return out


@lru_cache(maxsize=4)
def ways(map_: str) -> Ways:
    return Ways(floors.load(map_))


def tracks(s: Series, rounds: np.ndarray, map_: str) -> list[tuple[np.ndarray, np.ndarray]]:
    """For every round: positions (frames, 10, 2) as i2 and flags (frames, 10) as u1, one frame each STEP seconds."""
    if not len(rounds):
        return []
    way = ways(map_)
    A, B, key = [], [], []
    seen = []
    for k, r in enumerate(rounds):
        a, b = r["snaps"]
        t, xy, alive = s.snap_t[a:b].astype("f8"), s.snap_xy[a:b].astype("f8"), s.snap_alive[a:b]
        keep = np.concatenate([[True], np.diff(t) > 0.02])
        t, xy, alive = t[keep], xy[keep], alive[keep]
        seen.append((t, xy, alive))
        far = np.linalg.norm(np.diff(xy, axis=0), axis=2)
        i, p = np.nonzero((far > 120) & (alive[:-1, None] >> np.arange(10) & 1).astype(bool))
        A.append(xy[i, p])
        B.append(xy[i + 1, p])
        key.append(np.stack([np.full(len(i), k), i, p], 1))
    A, B, key = np.concatenate(A), np.concatenate(B), np.concatenate(key)
    bad = ~way.clear(A, B) if len(A) else np.zeros(0, bool)
    bends: dict[int, list] = {}
    for (k, seg, p), line in zip(key[bad].tolist(), way.find(A[bad], B[bad])):
        if line is not None:
            bends.setdefault(k, []).append((seg, p, line))

    out = []
    for k, r in enumerate(rounds):
        t, xy, alive = seen[k]
        grid = np.arange(0, min(LONGEST, float(r["end"])) + STEP / 2, STEP)
        i = np.clip(np.searchsorted(t, grid, "right") - 1, 0, len(t) - 2)
        gap = t[i + 1] - t[i]
        u = np.clip((grid - t[i]) / gap, 0, 1)
        pos = xy[i] + (xy[i + 1] - xy[i]) * u[:, None, None]
        flags = np.where(alive[i, None] >> np.arange(10) & 1, ALIVE, 0).astype("u1")
        near = np.minimum(np.abs(grid - t[i]), np.abs(t[i + 1] - grid)) <= SURE / 2
        for p in range(10):
            moved = np.linalg.norm(xy[i + 1, p] - xy[i, p], axis=1)
            quick = moved / gap > FASTEST
            pos[quick, p] = xy[i, p][quick]  # a teleport: wait, then be somewhere else
            flags[(gap > SURE) & ~near & (moved > 120), p] |= GUESS
        for seg, p, line in bends.get(k, ()):
            on = np.flatnonzero(i == seg)
            if not len(on):
                continue
            leg = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
            if leg[-1] / gap[on[0]] > FASTEST:
                pos[on, p] = xy[seg, p]
                continue
            want = u[on] * leg[-1]
            pos[on, p, 0], pos[on, p, 1] = np.interp(want, leg, line[:, 0]), np.interp(want, leg, line[:, 1])
        out.append((np.round(pos).astype("i2"), flags))
    return out
