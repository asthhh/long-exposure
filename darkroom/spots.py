"""Where a placed thing lies. The data has the hand (position and aim, exact), not the thing; this follows the aim.

The result is an estimate and the viewer says so. Counting is always done on the exact position of the hand.
"""

from __future__ import annotations

import numpy as np

from .floor import Floor

EYE = 160.0  # units from the ground to the eyes
STEP = 20.0

#: How far a hand can put or throw it, in units.
REACH = {
    "trapwire": 900, "spycam": 1000, "cyber-cage": 900, "turret": 450, "alarmbot": 450, "nanoswarm": 1000, "shear": 900,
    "razorvine": 1000, "trademark": 400, "sonic-sensor": 1200, "barrier-mesh": 1200, "poison-cloud": 1300, "gatecrash": 900,
    "barrier-orb": 900, "interceptor": 700, "crosscut": 700, "chokehold": 700, "recon-bolt": 4500, "shock-bolt": 3500, "haunt": 2500,
    "zero-point": 2500, "toxic-screen": 4500,
}  # fmt: skip
THROUGH = {"toxic-screen"}  # goes through walls


def lands(f: Floor, xy: np.ndarray, view: np.ndarray, ability: str) -> np.ndarray:
    """Estimated spots for many casts of one ability: (n, 2)."""
    xy = np.asarray(xy, "f8")
    flat = np.hypot(view[:, 0], view[:, 1])
    way = view[:, :2] / np.maximum(flat, 1e-6)[:, None]
    reach = np.full(len(xy), float(REACH.get(ability, 700)))
    if ability not in THROUGH and reach[:1].max(initial=0) <= 1300:
        down = view[:, 2] < -0.03
        reach[down] = np.minimum(reach[down], EYE * flat[down] / -view[down, 2])
    steps = np.arange(0, REACH.get(ability, 700) + STEP, STEP)
    line = xy[:, None] + way[:, None] * steps[None, :, None]
    ok = steps[None] <= reach[:, None]
    if ability not in THROUGH:
        # the hand may stand against a wall: the first metre is free
        ok &= np.cumsum(~f.inside(line) & (steps[None] > 100), 1) <= 2
    else:
        ok &= (line[..., 0] < f.top) & (line[..., 0] > f.top - f.span) & (line[..., 1] > f.left) & (line[..., 1] < f.left + f.span)
    last = np.maximum(ok.cumprod(1).sum(1) - 1, 0)
    return line[np.arange(len(xy)), last]
