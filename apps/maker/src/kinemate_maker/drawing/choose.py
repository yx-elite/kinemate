"""Chooses the views: which side is the front, which others are needed, and where to cut.

First-angle projection: the view from above stands below the front view, and the view from the
left stands at its right.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from OCP.TopoDS import TopoDS_Shape

from .features import Features, Holes, is_hole_floor
from .solid import Flat, Solid, Vec, bounds
from .views import Frame, cut_away, frame

X, Y, Z = np.eye(3)


@dataclass
class Choice:
    frames: dict[str, Frame]
    """By place on the sheet: "front", and "top" and "left" when they are needed."""
    cut: tuple[str, float] | None = None
    """The place that shows the section, and where along its frame's n it is cut."""
    carrier: str | None = None
    """The place whose view has the cutting line."""


def corners_along(solid: Solid, axis: Vec, holes: list[Holes]) -> int:
    """How much only a view along `axis` tells: the corners of its outline beyond a plain box.

    Steps along one way only, such as the collar on a flange, show in any view from the side. A
    look along the axis is needed when its outline has steps both ways, a slope or round corners.
    """
    across = [k for k in range(3) if abs(axis[k]) < 0.5]
    steps: dict[int, set[float]] = {k: set() for k in across}
    ends = np.round([solid.low, solid.high], 2).T
    along = int(np.argmax(np.abs(axis)))
    slopes = set()
    for flat in solid.flats:
        if abs(float(flat.out @ axis)) > 0.01 or flat.sunk or is_hole_floor(flat, holes):
            continue
        k = int(np.argmax(np.abs(flat.out)))
        level = round(float(flat.middle[k]), 2)
        if max(abs(flat.out)) < 0.999:
            slopes.add((k, level))
        elif along in flat.edge_on and level not in ends[k]:
            steps[k].add(level)
    corners = sum(map(len, steps.values())) if all(steps.values()) else 0
    rounds = {
        (round(r, 1), *(round(float(one.foot[k]), 1) for k in across))
        for r, ones in solid.fillets.items()
        for one in ones
        if r > 3 and abs(float(one.axis @ axis)) > 0.999
    }
    studs = [r for r in solid.rounds if not r.inside and abs(float(r.axis @ axis)) > 0.999]
    return 2 * (corners + len(slopes)) + len(rounds) + 3 * len(studs)


def _across(axis: Vec) -> tuple[Vec, Vec]:
    """Two ways square to an axis of the machine."""
    a, b = [way for way in (X, Y, Z) if abs(float(way @ axis)) < 0.5]
    return a, b


def _turned(features: Features, solid: Solid) -> Choice:
    """A turned part lies with its axis level. The end with the holes looks left, so the view from
    the left shows it, and the front is cut when there is anything inside."""
    assert features.axis is not None
    axis, foot = features.axis
    ends = [hole for hole in features.holes if abs(float(hole.out @ axis)) > 0.999]
    weight = sum(float(hole.out @ axis) * len(hole.spots) for hole in ends)
    if weight == 0 and features.steps:
        # Nothing at the ends: the thin end goes left, as it does on a lathe drawing.
        outside = [step for step in features.steps if not step.inside]
        first = min(outside, key=lambda step: step.low)
        last = max(outside, key=lambda step: step.high)
        weight = first.r * -1 + last.r
        weight = -1 if weight >= 0 else 1
    u = -axis if weight > 0 else axis
    v, w = _across(axis)
    if abs(v[2]) < abs(w[2]):
        v = w
    off = [hole for hole in ends for g in hole.groups if g.kind == "circle"]
    if off:
        # Turn the part so that the cut goes through the holes of its first bolt circle.
        group = next(g for g in off[0].groups if g.kind == "circle")
        ways = [(s - foot) - axis * float((s - foot) @ axis) for s in group.spots]
        if not any(_level(way, v) for way in ways):
            other = np.cross(axis, v)
            v = other if any(_level(way, other) for way in ways) else _unit(ways[0])
    cross = [h for h in features.holes if abs(float(h.out @ axis)) < 0.01]
    front = frame(u, v)
    if cross and not off and abs(float(front.n @ cross[0].out)) < 0.9:
        front = frame(u, -np.cross(u, cross[0].out))
    inside = any(step.inside and not _threaded(step.r, ends) for step in features.steps)
    frames = {"front": front}
    plain = not ends and not inside
    if not plain or any(abs(float(f.out @ front.v)) > 0.01 for f in solid.flats):
        frames["left"] = front.beside()
    if inside and not cross:
        return Choice(frames, ("front", float(foot @ front.n)), "left")
    return Choice(frames)


def _threaded(r: float, holes: list[Holes]) -> bool:
    return any(hole.thread and abs(hole.d / 2 - r) < 0.05 for hole in holes)


def _level(way: Vec, v: Vec) -> bool:
    return abs(float(way @ v)) > 0.999 * float(np.linalg.norm(way))


def _unit(way: Vec) -> Vec:
    return way / np.linalg.norm(way)


def _reaches(flat: Flat, way: Vec, level: float) -> bool:
    """True when a cut at `level` goes through a floor, and not just along its edge."""
    along = [float(corner @ way) for corner in flat.corners]
    return min(along) + 0.5 < level < max(along) - 0.5


def _keeps_outline(shape: TopoDS_Shape, solid: Solid, look: Frame, level: float) -> bool:
    """True when what is left after a cut is as wide and as high as the part. A cut behind a boss
    would make the boss vanish from the sheet."""
    low, high = bounds(cut_away(shape, look, level))
    gone = np.abs((high - low) - (solid.high - solid.low))
    return float(gone @ np.abs(look.u)) < 0.1 and float(gone @ np.abs(look.v)) < 0.1


def _cut(
    shape: TopoDS_Shape,
    solid: Solid,
    features: Features,
    frames: dict[str, Frame],
    needed: set[str],
) -> Choice:
    """Cuts a view nobody needs from outside, through the holes that hide the most."""
    best: tuple[float, str, float, str] | None = None
    middles = {p: float((solid.low + solid.high) @ f.n) / 2 for p, f in frames.items()}
    sizes = {p: abs(float((solid.high - solid.low) @ f.n)) for p, f in frames.items()}
    for place, look in frames.items():
        if place in needed:
            continue
        across = [h for h in features.holes if abs(float(h.out @ look.n)) < 0.01 and not h.boss]
        pockets = [f for f in solid.flats if f.sunk and not is_hole_floor(f, features.holes)]
        pockets = [f for f in pockets if abs(float(f.out @ look.n)) < 0.01]
        studs = [r for r in solid.rounds if not r.inside and r.r > 3]
        studs = [r for r in studs if abs(float(r.axis @ look.n)) < 0.01]
        levels = {round(float(s @ look.n), 4) for h in across for s in h.spots}
        levels |= {round(float(f.middle @ look.n), 4) for f in pockets}
        for level in levels:
            deep = [f for f in pockets if _reaches(f, look.n, level)]
            score, steps = 4.0 * len(deep), bool(deep)
            for hole in across:
                far = [abs(float(spot @ look.n) - level) for spot in hole.spots]
                through = sum(d < 1e-3 for d in far)
                if through:
                    steps = steps or hole.stepped
                    score += 3 if hole.head else 2 if hole.stepped or hole.marks.fit else 1
                    score += 0.1 * through
                score -= 0.5 * sum(1e-3 < d < hole.widest / 2 for d in far)
            # A boss is cut through its own middle, with the bore in it: that is where its wall shows.
            bosses = [r for r in studs if abs(float(r.foot @ look.n) - level) < 1e-3]
            if bosses:
                score, steps = score + 2, steps or score >= 1
            # Two cuts that say as much: the one nearer the middle is easier to read.
            score -= 0.5 * abs(level - middles[place]) / sizes[place]
            carriers = [p for p, f in frames.items() if abs(float(f.n @ look.n)) < 0.01]
            better = steps and carriers and (best is None or score > best[0] + 1e-9)
            if better and _keeps_outline(shape, solid, look, level):
                face_on = [
                    p
                    for p in carriers
                    if any(abs(float(h.out @ frames[p].n)) > 0.999 for h in across)
                ]
                best = score, place, level, (face_on or carriers)[0]
    if best is None:
        return Choice(frames)
    return Choice(frames, (best[1], best[2]), best[3])


def choose_views(shape: TopoDS_Shape, solid: Solid, features: Features) -> Choice:
    if features.axis is not None:
        return _turned(features, solid)
    drilled = {k: [hole for hole in features.holes if abs(hole.out[k]) > 0.999] for k in range(3)}
    tells = {k: corners_along(solid, way, features.holes) for k, way in enumerate((X, Y, Z))}
    needed = {k for k in range(3) if drilled[k] or tells[k]}
    if not needed:
        needed = {int(np.argmin(solid.high - solid.low))}
    # The front is the side that tells the most. The view from above can't be it: it has its place.
    sides = [k for k in (1, 0) if k in needed] or [1]
    front_axis = max(sides, key=lambda k: (tells[k], k))
    looks = sum(float(h.out[front_axis]) * len(h.spots) for h in drilled[front_axis])
    way = (X if front_axis == 0 else Y) * (1 if looks > 0 else -1)
    front = Frame(np.cross(Z, way), Z, way)
    frames = {"front": front}
    other = 1 - front_axis
    if 2 in needed or other not in needed:
        # A tall plate has its second view at its side and a wide one below: that fills a sheet best.
        sizes = solid.high - solid.low
        if 2 in needed or sizes[other] >= sizes[2]:
            frames["top"] = front.below()
    if other in needed or "top" not in frames:
        frames["left"] = front.beside()
    names = {front_axis: "front", 2: "top", other: "left"}
    return _cut(shape, solid, features, frames, {names[k] for k in needed if names[k] in frames})
