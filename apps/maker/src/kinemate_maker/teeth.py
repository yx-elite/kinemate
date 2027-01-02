"""The outline of a gear's tooth, as a rack cutter to ISO 53 leaves it, and the sizes to measure it by.

Every point of the cutter touches the gear once, where its normal goes through the pitch point. So each
point of the cutter gives one exact point of the gear: its straight flank the involute, and its round tip
the curve at the root, also where that cuts into the flank. All is worked out in the transverse plane.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

#: The basic rack of ISO 53, profile A, in modules: how high the cutter's tooth is, and how round its tip.
ROOT, TIP_ROUND, HEAD = 1.25, 0.38, 1.0


def inv(angle: float) -> float:
    return math.tan(angle) - angle


@dataclass(frozen=True)
class Teeth:
    """A gear's teeth. `module` and `pressure` are those across the tooth, as the cutter has them."""

    module: float
    count: int
    pressure: float = 20.0
    helix: float = 0.0
    shift: float = 0.0
    #: How much thinner each tooth is at the reference circle than half the pitch, in mm, along it.
    thinner: float = 0.0

    @property
    def across(self) -> float:
        return self.module / math.cos(math.radians(self.helix))

    @property
    def angle(self) -> float:
        """The pressure angle in the transverse plane."""
        return math.atan(math.tan(math.radians(self.pressure)) / math.cos(math.radians(self.helix)))

    @property
    def reference(self) -> float:
        return self.across * self.count

    @property
    def base(self) -> float:
        return self.reference * math.cos(self.angle)

    @property
    def tip(self) -> float:
        return self.reference + 2 * self.module * (HEAD + self.shift)

    @property
    def root(self) -> float:
        return self.reference - 2 * self.module * (ROOT - self.shift)

    def half(self, r: float) -> float:
        """Half the angle one tooth takes at radius `r`, on its involute."""
        here = math.acos(min(1.0, self.base / 2 / r))
        wide = math.pi * self.across / 2 + 2 * self.shift * self.module * math.tan(self.angle)
        return (wide - self.thinner) / self.reference + inv(self.angle) - inv(here)


def least_teeth(pressure: float = 20.0, helix: float = 0.0, shift: float = 0.0) -> float:
    """Below so many teeth the cutter cuts into the flank near the root (undercut)."""
    one = Teeth(1, 10, pressure, helix)
    return 2 * (HEAD - shift) / math.cos(math.radians(helix)) / math.sin(one.angle) ** 2


def _root_curve(t: Teeth, steps: int = 60) -> np.ndarray:
    """Radius and half the tooth's angle along what the cutter's round tip leaves, from the root outward."""
    lean = math.radians(t.pressure)
    slant = math.cos(math.radians(t.helix))
    round_by = TIP_ROUND * t.module
    deep = (ROOT - t.shift) * t.module
    # The middle of the tip's round, seen across the tooth and measured from the middle of the cutter's tooth.
    wide = (math.pi / 4 - ROOT * math.tan(lean)) * t.module
    centre = wide - round_by * (1 - math.sin(lean)) / math.cos(lean) + t.thinner * slant / 2
    found = []
    r = t.reference / 2
    for a in np.linspace(0.0, math.pi / 2 - lean, steps):
        # `a` turns from the lowest point of the round up to where the flank starts.
        u = (centre + round_by * math.sin(a)) / slant
        v = -(deep - round_by) - round_by * math.cos(a)
        # The normal there, in the transverse plane, meets the pitch line this far from the point.
        nu, nv = math.sin(a) * slant, -math.cos(a)
        roll = (u - v * nu / nv) / r
        x, y = u - r * roll, r + v
        radius = math.hypot(x, y)
        angle = math.atan2(x, y) + roll
        found.append((radius, math.pi / t.count - angle))
    return np.array(found)


def flank(t: Teeth, points: int = 9) -> tuple[np.ndarray, np.ndarray]:
    """One side of a tooth, as (radius, half angle): its root curve and its involute, up to the tip."""
    root = _root_curve(t)
    tip, base = t.tip / 2, t.base / 2
    if t.half(tip) <= 0:
        raise ValueError(f"{t.count} teeth with this profile shift come to a point below their tip")
    low = float(root[-1][0])
    if t.count < least_teeth(t.pressure, t.helix, t.shift):
        # The cutter's tip cuts into the flank: the tooth is as thin as the thinner of the two leaves it.
        thinnest = int(root[:, 1].argmin())
        join = next(
            k
            for k in range(thinnest, len(root))
            if root[k][0] > base and root[k][1] >= t.half(root[k][0])
        )
        low = float(root[join][0])
        root = np.vstack([root[:join], [low, t.half(low)]])
    rising = low + (tip - low) * (1 - np.cos(np.linspace(0, math.pi / 2, points)))
    involute = np.array([(r, t.half(r)) for r in rising])
    return root, involute


def span(t: Teeth) -> tuple[int, float]:
    """Over how many teeth a micrometer measures the gear, and what it then reads, in mm."""
    normal = math.radians(t.pressure)
    shown = t.count * inv(t.angle) / inv(normal)
    teeth = max(2, round(shown * t.pressure / 180 + 0.5 + 2 * t.shift / math.pi / math.tan(normal)))
    flat = math.cos(normal) * ((teeth - 0.5) * math.pi + t.count * inv(t.angle))
    thinner = t.thinner * math.cos(math.radians(t.helix)) * math.cos(normal)
    return teeth, t.module * (flat + 2 * t.shift * math.sin(normal)) - thinner
