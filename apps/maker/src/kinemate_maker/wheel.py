"""The teeth of a worm wheel, worked out as its hob leaves them: a cutter as its worm, a little higher at the tips.

In each plane across the wheel the worm is a rack of its own, more slanted the further the plane is from the
middle. That rack rolls on the wheel, and every point of it leaves one point where its normal goes through
the pitch point. Of all that is swept, the outermost stays as the side of the space.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from .teeth import HEAD, ROOT

Json = dict[str, Any]
#: How round the hob's tip is, and how much bigger the wheel is at its ends than in the middle of its teeth, in modules.
TIP, GROWS = 0.2, 0.5


def tip_at(one: Json, worm: Json, h: float) -> float:
    """How far out the teeth reach at `h` from the middle: round the worm's root, up to the blank's outer size."""
    m, r = one["module"], one["module"] * one["count"] / 2
    apart = worm["d"] / 2 + r + one["shift"] * m
    most = r + (HEAD + one["shift"] + GROWS) * m
    throat = worm["d"] / 2 - HEAD * m
    if abs(h) >= throat:
        return most
    soft = 0.06 * m
    round_it = apart - math.sqrt(throat**2 - h**2)
    return -soft * math.log(math.exp((most - round_it) / soft) + 1) + most


def space(one: Json, worm: Json, h: float, points: int) -> tuple[np.ndarray, np.ndarray]:
    """Both sides of the space between two teeth at `h` from the middle, as (radius, angle): down the left one, then up the right one."""
    tip, reach = tip_at(one, worm, h), worm["d"] / 2 + ROOT * one["module"]
    sides = []
    for side in (-1, 1):
        r_cut, a_cut = _swept(one, worm, h, side, reach)
        low = float(r_cut.min())
        at = low + (tip - low) * (1 - np.cos(np.linspace(0, math.pi / 2, points)))
        sides.append(np.stack([at, [_outermost(r_cut, a_cut, q, side) for q in at]], axis=1))
    # Both end at one radius, where the hob's flat tip passes.
    low = max(side[0][0] for side in sides)
    for side in sides:
        side[0][0] = low
    return sides[0][::-1], sides[1]


def _swept(
    one: Json, worm: Json, h: float, side: int, reach: float
) -> tuple[np.ndarray, np.ndarray]:
    m, r = one["module"], one["module"] * one["count"] / 2
    lead = math.pi * m * worm["count"] * worm["hand"]
    steep = math.tan(math.radians(one["pressure"])) / math.cos(
        math.atan(m * worm["count"] / worm["d"])
    )
    half = math.pi * m / 4 + one["thinner"] / 2
    # The hob's tooth in the plane of its axis, from the middle of its tip, round the corner and up the side.
    lean, bend = math.atan(steep), TIP * m
    edge = half - (reach - worm["d"] / 2) * steep
    centre = (reach - bend, edge + bend * steep - bend / math.cos(lean))
    corner = [
        (centre[0] + bend * math.cos(a), centre[1] + bend * math.sin(a))
        for a in np.linspace(0, math.pi / 2 - lean, 30)
    ]
    start = corner[-1]
    out = worm["d"] / 2 - (HEAD + GROWS + 1.0) * m
    sides = [
        (q, start[1] + (start[0] - q) * steep)
        for q in np.linspace(start[0], max(out, 0.05), 60)[1:]
    ]
    rho, wide = np.array([(reach, 0.0), *corner, *sides]).T
    # Seen in the plane at `h`, a point that far from the worm's axis stands this far round it.
    flat = rho**2 - h**2
    keep = flat > 1e-6
    q = np.sqrt(flat[keep])
    u = side * wide[keep] + lead * np.arctan2(h, q) / (2 * math.pi)
    v = worm["d"] / 2 + one["shift"] * m - q
    du, dv = np.gradient(u), np.gradient(v)
    roll = u + v * dv / np.where(abs(du) < 1e-12, 1e-12, du)
    x, y = u - roll, r + v
    return np.hypot(x, y), np.arctan2(x, y) + roll / r


def _outermost(r: np.ndarray, a: np.ndarray, at: float, side: int) -> float:
    """Of every place where the swept line passes the radius `at`, the one furthest into the tooth."""
    low, high = np.minimum(r[:-1], r[1:]), np.maximum(r[:-1], r[1:])
    k = np.nonzero((low <= at) & (high >= at) & (high - low > 1e-12))[0]
    along = (at - r[k]) / (r[k + 1] - r[k])
    found = [*(a[k] + (a[k + 1] - a[k]) * along), *a[abs(r - at) < 1e-6]]
    return float(max(found) if side > 0 else min(found))
