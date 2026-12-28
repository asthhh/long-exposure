"""The maps. No picture of a map is used anywhere: walls, boxes and doors appear because nobody ever stands in them.

Pictures are turned like the minimap in the game: right is +y, up is +x.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import cache

import cv2
import numpy as np
from scipy import ndimage
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

from . import callouts, feed, index
from .paths import SHARED

SIZE = 1400  # pixels of the drawn floor
CELL = 40  # game units (centimetres) of the walking grid
ROOM = 300  # empty margin around the floor
ENOUGH = 100_000  # sightings: with fewer the walls have holes


@dataclass
class Floor:
    map: str
    top: float  # largest x, at the upper edge of the picture
    left: float  # smallest y, at the left edge
    span: float  # game units along one side of the square picture
    points: int  # how many sightings drew it
    picture: np.ndarray  # u1, SIZE × SIZE
    walk: np.ndarray  # bool, cells
    zone: np.ndarray  # u1 per cell, 255 where nobody walks
    names: list[str]
    site: list[str]  # the site letter of each zone, or ''
    spots: np.ndarray  # x, y of each name

    def cell(self, xy) -> tuple[np.ndarray, np.ndarray]:
        xy = np.asarray(xy, "f8")
        n = len(self.walk) - 1
        row = np.clip(((self.top - xy[..., 0]) / CELL).astype(int), 0, n)
        col = np.clip(((xy[..., 1] - self.left) / CELL).astype(int), 0, n)
        return row, col

    def zone_of(self, xy) -> np.ndarray:
        return self.near[self.cell(xy)]

    def inside(self, xy) -> np.ndarray:
        """Is this a place where people walk?"""
        xy = np.asarray(xy, "f8")
        box = (xy[..., 0] < self.top) & (xy[..., 0] > self.top - self.span) & (xy[..., 1] > self.left)
        return box & (xy[..., 1] < self.left + self.span) & self.walk[self.cell(xy)]

    def fits(self, xy) -> bool:
        """Were these positions really played on this map?"""
        return len(xy) < 20 or bool(self.inside(xy).mean() > 0.75)

    @property
    def near(self) -> np.ndarray:
        """Zones without holes: a step beside the floor belongs to the closest zone."""
        if not hasattr(self, "_near"):
            i = ndimage.distance_transform_edt(self.zone == 255, return_distances=False, return_indices=True)
            self._near = self.zone[tuple(i)]
        return self._near


def graph(walk: np.ndarray, cost: np.ndarray | None = None) -> tuple[csr_matrix, np.ndarray]:
    """Steps between neighbouring cells, in game units. Corners cannot be cut."""
    n = len(walk)
    node = -np.ones((n, n), int)
    node[walk] = np.arange(walk.sum())
    rows, cols, far = [], [], []
    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        a = walk[: n - dy, max(0, -dx) : n - max(0, dx)]
        b = walk[dy:, max(0, dx) : n - max(0, -dx)]
        ok = a & b
        if dy and dx:
            ok &= walk[: n - dy, max(0, dx) : n - max(0, -dx)] & walk[dy:, max(0, -dx) : n - max(0, dx)]
        i = node[: n - dy, max(0, -dx) : n - max(0, dx)][ok]
        j = node[dy:, max(0, dx) : n - max(0, -dx)][ok]
        w = np.full(len(i), CELL * np.hypot(dy, dx))
        if cost is not None:
            c = cost[walk]
            w = w * (c[i] + c[j]) / 2
        rows += [i, j]
        cols += [j, i]
        far += [w, w]
    m = walk.sum()
    return csr_matrix((np.concatenate(far), (np.concatenate(rows), np.concatenate(cols))), (m, m)), node


def sightings(map_: str, known: Floor | None = None) -> np.ndarray:
    """Every new position of every living player on this map, over all teams.

    With a first drawing at hand, rounds that do not fit it are left out: in two series the feed has glued a game on
    another map onto a game on Bind.
    """
    out = []
    for i, m in index.matches().items():
        if map_ not in m.maps or not index.cached(i).exists():
            continue
        s = feed.load(index.cached(i))
        for r in s.rounds:
            if s.games[r["game"]].map != map_:
                continue
            a, b = r["snaps"]
            xy, alive = s.snap_xy[a:b], s.snap_alive[a:b]
            new = np.ones((b - a, 10), bool)
            new[1:] = (xy[1:] != xy[:-1]).any(-1)
            new &= (alive[:, None] >> np.arange(10) & 1).astype(bool)
            if known is None or known.fits(xy[new]):
                out.append(xy[new])
    return np.concatenate(out).astype("f4") if out else np.zeros((0, 2), "f4")


def draw(map_: str, known: Floor | None = None) -> Floor:
    p = sightings(map_, known)
    # a few sightings are far outside the map: keep the one big place where everybody is
    near = p[(np.abs(p) < 20_000).all(1)]
    grid = np.histogram2d(near[:, 0], near[:, 1], np.arange(-20_000, 20_001, 200))[0]
    parts, _ = ndimage.label(grid >= max(3, len(p) / 200_000), np.ones((3, 3)))
    main = parts == np.bincount(parts.ravel(), grid.ravel())[1:].argmax() + 1
    i = np.clip(((p + 20_000) / 200).astype(int), 0, 199)
    p = p[main[i[:, 0], i[:, 1]]]
    lo, hi = p.min(0) - ROOM, p.max(0) + ROOM
    span = float((hi - lo).max())
    mid = (lo + hi) / 2
    top, left = float(mid[0] + span / 2), float(mid[1] - span / 2)
    unit = span / SIZE
    grid = np.zeros((SIZE, SIZE), "f4")
    row, col = ((top - p[:, 0]) / unit).astype(int), ((p[:, 1] - left) / unit).astype(int)
    np.add.at(grid, (np.clip(row, 0, SIZE - 1), np.clip(col, 0, SIZE - 1)), 1)
    soft = cv2.GaussianBlur(grid, (0, 0), 0.9)
    light = np.log1p(soft * 3.0e6 / len(p) * 2)
    floor_ = np.percentile(light[light > 0.02], 99.8)
    picture = (np.clip(light / floor_, 0, 1) ** 0.9 * 255).astype("u1")

    cells = int(np.ceil(span / CELL))
    count = np.zeros((cells, cells), "i4")
    np.add.at(count, (((top - p[:, 0]) / CELL).astype(int), ((p[:, 1] - left) / CELL).astype(int)), 1)
    walk = count >= max(3, len(p) / 400_000)
    walk = ndimage.binary_closing(walk, np.ones((2, 2))) | walk
    parts, _ = ndimage.label(walk, np.ones((3, 3)))
    size = np.bincount(parts.ravel())
    size[0] = 0
    walk = np.isin(parts, np.where(size > 0.01 * size.max())[0])

    named = callouts.of(map_)
    f = Floor(map_, top, left, span, len(p), picture, walk, np.full(walk.shape, 255, "u1"),
              [c[0] for c in named], [c[1] for c in named], np.array([c[2:] for c in named], "f8").reshape(-1, 2))  # fmt: skip
    if named:
        g, node = graph(walk)
        away, near = ndimage.distance_transform_edt(~walk, return_indices=True)
        row, col = f.cell(f.spots)
        start = node[near[0][row, col], near[1][row, col]]
        f.offset = away[row, col] * CELL  # how far a name lies from the floor: a check on the names
        far = dijkstra(g, indices=start)
        f.zone[walk] = far.argmin(0)
        f.zone[walk] = np.where(np.isinf(far.min(0)), 255, f.zone[walk])
    return f


def webp(picture: np.ndarray) -> bytes:
    ok, data = cv2.imencode(".webp", picture, [cv2.IMWRITE_WEBP_QUALITY, 82])
    if not ok:
        raise RuntimeError("The floor could not be drawn")
    return data.tobytes()


def save(f: Floor) -> None:
    SHARED.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        SHARED / f"floor-{f.map}.npz", top=f.top, left=f.left, span=f.span, points=f.points, picture=np.frombuffer(webp(f.picture), "u1"),
        walk=np.packbits(f.walk), cells=len(f.walk), zone=f.zone, names=f.names, site=f.site, spots=f.spots,
    )  # fmt: skip


@cache
def load(map_: str) -> Floor:
    with np.load(SHARED / f"floor-{map_}.npz") as z:
        n = int(z["cells"])
        walk = np.unpackbits(z["walk"])[: n * n].reshape(n, n).astype(bool)
        return Floor(map_, float(z["top"]), float(z["left"]), float(z["span"]), int(z["points"]), cv2.imdecode(z["picture"], cv2.IMREAD_GRAYSCALE), walk,
                     z["zone"], [str(x) for x in z["names"]], [str(x) for x in z["site"]], z["spots"])  # fmt: skip


def drawing(map_: str) -> bytes:
    """The floor as a WebP, grey on black."""
    with np.load(SHARED / f"floor-{map_}.npz") as z:
        return z["picture"].tobytes()


def maps() -> list[str]:
    return sorted(p.stem[6:] for p in SHARED.glob("floor-*.npz"))
