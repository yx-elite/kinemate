"""What a drawing has to say about a part: its holes, its round steps and its marked faces.

Holes that are alike are one thing here, also when they come from two ports: a workshop wants to
read "8x M4" once. Every number comes from the plan. The shape only says what the plan leaves out,
and a number read from it is pulled to the plan's own when they are the same.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from .solid import Bevel, Flat, Round, Solid, Vec

SAME = 0.02


@dataclass
class Group:
    """Holes that were placed together: a grid, a bolt circle, or just a row of spots."""

    kind: str
    spots: list[Vec]
    d: float = 0
    middle: Vec | None = None


@dataclass
class Marks:
    """What a port asks for beside its size."""

    fit: dict[str, Any] | None = None
    datum: dict[str, Any] | None = None
    controls: list[dict[str, Any]] = field(default_factory=list)
    ra: dict[str, Any] | None = None

    def __bool__(self) -> bool:
        return bool(self.fit or self.datum or self.controls or self.ra)


@dataclass
class Holes:
    """All holes of one kind that look one way, or round studs (`boss`)."""

    out: Vec
    d: float
    depth: float | None
    marks: Marks
    groups: list[Group]
    thread: str | None = None
    outer: float = 0
    head: tuple[float, float] | None = None
    sink: bool = False
    """True when `head` is the 90 degree sink of a countersunk screw, and no counterbore."""
    boss: bool = False
    long: tuple[Vec, float] | None = None
    """A slot: the way it runs, and how much longer than wide it is."""

    def ends(self, spot: Vec) -> list[Vec]:
        """Where its round walls have their axis: both ends of a slot."""
        if not self.long:
            return [spot]
        half = self.long[0] * self.long[1] / 2
        return [spot - half, spot + half]

    @property
    def spots(self) -> list[Vec]:
        return [spot for group in self.groups for spot in group.spots]

    @property
    def widest(self) -> float:
        return max(self.d, self.outer, self.head[0] if self.head else 0) + (
            self.long[1] if self.long else 0
        )

    @property
    def stepped(self) -> bool:
        """True when a look from outside does not say how it goes on inside."""
        return not self.boss and (self.head is not None or self.depth is not None)


@dataclass
class Face:
    """A flat face with a mark on it: a datum, a control or a roughness."""

    at: Vec
    out: Vec
    marks: Marks


@dataclass
class Features:
    holes: list[Holes]
    faces: list[Face]
    axis: tuple[Vec, Vec] | None
    """The axis of a turned part and a point of it, None for any other part."""
    steps: list[Round]
    """The round steps of a turned part, outside and inside."""
    step_marks: dict[int, Marks]
    """The marks of a step, by its place in `steps`."""
    reasons: list[tuple[str, dict[str, Any]]]
    """Why each tolerance is there: what it is, and the plan's entry for it."""
    teeth: list[dict[str, Any]]
    """Its gears, racks and threads of ball screws, as the plan has them."""


class Snap:
    """Pulls a length read from the shape to the plan's own number."""

    def __init__(self, part: dict[str, Any]) -> None:
        known: set[float] = {0.0}
        for block in part.get("blocks") or []:
            if block["shape"] == "box":
                known.update(block["from"], block["to"])
            else:
                end = np.array(block["at"]) + np.array(block["axis"]) * block["length"]
                known.update(block["at"], map(float, end))
                known.update((block["d"], block["bore"], block["d"] / 2, block["bore"] / 2))
        for port in part["ports"]:
            known.update(port["at"])
            hole = port["hole"]
            if hole:
                known.update((hole["d"], hole["outer"], hole["depth"] or 0))
                known.update((hole["head"] or {}).values())
        self.known = np.array(sorted(known))

    def __call__(self, value: float) -> float:
        near = float(self.known[np.argmin(np.abs(self.known - value))])
        return near if abs(near - value) < SAME else round(value, 2) + 0.0


def _fits_hole(port: dict[str, Any]) -> bool:
    """False for a fit of another size than the port's hole: it is for the round wall about it."""
    fit, hole = port["fit"], port["hole"]
    if not fit or not hole:
        return False
    sizes = [hole["d"], hole["outer"], *([hole["head"]["d"]] if hole["head"] else [])]
    return min(abs(fit["d"] - size) for size in sizes) < SAME


def _marks(port: dict[str, Any]) -> Marks:
    fit = None if port["hole"] and not _fits_hole(port) else port["fit"]
    return Marks(fit, port["datum"], list(port["controls"]), port["ra"])


def _group(port: dict[str, Any]) -> Group:
    spots = [np.array(spot, float) for spot in port["spots"]]
    pattern = port["pattern"]
    if pattern and pattern["kind"] == "circle":
        return Group("circle", spots, pattern["d"], np.array(port["at"], float))
    if pattern and pattern["kind"] == "grid":
        return Group("grid", spots)
    return Group("free", spots)


def planned_holes(ports: Iterable[dict[str, Any]]) -> list[Holes]:
    found: dict[str, Holes] = {}
    for port in ports:
        hole = port["hole"]
        if not hole:
            continue
        head = (hole["head"]["d"], hole["head"]["depth"]) if hole["head"] else None
        marks = _marks(port)
        said = {k: v for k, v in (marks.fit or {}).items() if k != "why"}
        alike = repr(
            (
                port["out"],
                hole,
                hole.get("long") and port["along"],
                said,
                marks.datum,
                marks.controls,
                marks.ra,
            )
        )
        group = _group(port)
        if alike in found:
            found[alike].groups.append(group)
            continue
        found[alike] = Holes(
            np.array(port["out"], float),
            hole["d"],
            hole["depth"],
            marks,
            [group],
            hole["thread"],
            hole["outer"],
            head,
            bool(head and hole["head"].get("angle")),
            long=(np.array(port["along"], float), hole["long"]) if hole.get("long") else None,
        )
    return list(found.values())


def _same_marks(a: Marks, b: Marks) -> bool:
    """True when two marks read the same. A frame or a datum belongs to one side only."""
    if a.datum or b.datum or a.controls or b.controls:
        return False
    fits = [{k: v for k, v in (one.fit or {}).items() if k != "why"} for one in (a, b)]
    return fits[0] == fits[1] and (a.ra or {}).get("um") == (b.ra or {}).get("um")


def both_sides(hole: Holes, other: Holes) -> bool:
    """True when two sets of holes are the same ones, drilled from the two sides of the part: they
    are alike, and each stands right behind one of the other set."""
    sizes = [(h.d, h.depth, h.thread, h.outer, h.head, h.sink, h.boss) for h in (hole, other)]
    if sizes[0] != sizes[1] or float(hole.out @ other.out) > -0.999:
        return False
    if len(hole.spots) != len(other.spots) or not _same_marks(hole.marks, other.marks):
        return False
    return all(any(_off(a, b, hole.out) < SAME for b in other.spots) for a in hole.spots)


def _off(point: Vec, foot: Vec, axis: Vec) -> float:
    way = point - foot
    return float(np.linalg.norm(way - axis * float(way @ axis)))


def _turned_axis(part: dict[str, Any], solid: Solid) -> tuple[Vec, Vec] | None:
    """The one axis all blocks are round about, when the part can be turned on a lathe. Without blocks, the shape alone says it."""
    blocks = part.get("blocks") or []
    if not blocks:
        return _turned_shape(solid)
    if any(block["shape"] != "round" for block in blocks):
        return None
    axis = np.abs(np.array(blocks[0]["axis"], float))
    foot = np.array(blocks[0]["at"], float)
    for block in blocks:
        beside = _off(np.array(block["at"], float), foot, axis) > SAME
        if beside or abs(float(np.array(block["axis"]) @ axis)) < 0.999:
            return None
    flats = [f for f in solid.flats if 1e-3 < abs(float(f.out @ axis)) < 0.999]
    return None if flats else (axis, foot)


def _turned_shape(solid: Solid) -> tuple[Vec, Vec] | None:
    """The same from the shape: as wide as its widest round wall, every stud about that axis and no slanted flat. Holes may be anywhere."""
    studs = [one for one in solid.rounds if not one.inside]
    if not studs:
        return None
    widest = max(studs, key=lambda one: one.r)
    axis, foot = np.abs(widest.axis), widest.foot
    about = all(
        abs(float(one.axis @ axis)) > 0.999 and _off(one.foot, foot, axis) < SAME for one in studs
    )
    wide = [side for side, way in zip(solid.high - solid.low, axis, strict=True) if way < 0.5]
    fills = all(abs(side - 2 * widest.r) < SAME for side in wide)
    slanted = any(1e-3 < abs(float(flat.out @ axis)) < 0.999 for flat in solid.flats)
    return (axis, foot) if about and fills and not slanted else None


def drilled_by(one: Round, holes: list[Holes]) -> bool:
    """True when a bore of the shape is one of the plan's holes, or its counterbore."""
    for hole in holes:
        if abs(float(hole.out @ one.axis)) < 0.999:
            continue
        sizes = [hole.d / 2, hole.outer / 2, *([hole.head[0] / 2] if hole.head else [])]
        if min(abs(one.r - size) for size in sizes) > 0.05:
            continue
        if any(
            _off(end, one.foot, one.axis) < 0.05 for spot in hole.spots for end in hole.ends(spot)
        ):
            return True
    return False


def _round_ports(ports: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Ports with a fit for a round wall. Beside a hole, the other marks are the hole's."""
    only = {"hole": None, "datum": None, "controls": [], "ra": None}
    return [
        {**port, **only} if port["hole"] else port
        for port in ports
        if port["fit"] and not _fits_hole(port)
    ]


def _marks_for(one: Round, ports: list[dict[str, Any]]) -> Marks:
    """The fit of a round wall. Two seats of one diameter: the port that lies on this one counts."""

    def away(port: dict[str, Any]) -> tuple[float, float]:
        at = float(np.array(port["at"], float) @ one.axis)
        return max(one.low - at, at - one.high, 0), abs(at - (one.low + one.high) / 2)

    near = [
        port
        for port in ports
        if _off(np.array(port["at"], float), one.foot, one.axis) < SAME
        and abs(port["fit"]["d"] - 2 * one.r) < SAME
    ]
    return _marks(min(near, key=away)) if near else Marks()


def _with_bevels(one: Round, solid: Solid) -> tuple[float, float]:
    """Where a round wall ends when the broken edges at its ends are counted as a part of it."""
    low, high = one.low, one.high
    for bevel in solid.bevels:
        if bevel.about is None or abs(float(bevel.about @ one.axis)) < 0.999:
            continue
        at = float(bevel.middle @ one.axis)
        beside = (
            _off(bevel.middle, one.foot, one.axis) < SAME and bevel.r - bevel.other < one.r + SAME
        )
        if beside and one.r < bevel.r + SAME:
            if abs(at - bevel.leg / 2 - one.high) < SAME:
                high += bevel.leg
            elif abs(at + bevel.leg / 2 - one.low) < SAME:
                low -= bevel.leg
    return low, high


def _open_ends(one: Round, low: float, high: float, solid: Solid) -> tuple[bool, bool]:
    """Whether a bore is open at its low and its high end. It looks just past the end, close to the wall: a floor has material
    there, also one with a smaller hole in it or the cone of a drill."""
    side = np.roll(one.axis, 1)
    rims = [0.98 * one.r * way for way in (side, -side, np.cross(one.axis, side))]
    met = [
        sum(solid.solid_at(one.foot + one.axis * at + rim) for rim in rims)
        for at in (low - 0.05, high + 0.05)
    ]
    return met[0] < 2, met[1] < 2


def _unplanned(
    solid: Solid, holes: list[Holes], snap: Snap, ports: list[dict], rounds: list[Round]
) -> list[Holes]:
    """Bores and studs that are in the shape but in no port, such as the bore of a round block."""
    found: dict[str, Holes] = {}
    for one in rounds:
        if drilled_by(one, holes):
            continue
        k = int(np.argmax(np.abs(one.axis)))
        low, high = _with_bevels(one, solid)
        under, up = low < solid.low[k] + SAME, high > solid.high[k] - SAME
        if one.inside:
            under, up = _open_ends(one, low, high, solid)
        through = one.inside and under and up
        marks = _marks_for(one, ports)
        d = snap(2 * one.r)
        out = one.axis if up or not one.inside else -one.axis
        depth = None if through else snap(high - low)
        group = Group("free", [one.foot + one.axis * (one.high if up else one.low)])
        alike = repr((out.tolist(), d, depth, one.inside, bool(marks) and id(one)))
        if alike in found:
            found[alike].groups.append(group)
        else:
            found[alike] = Holes(out, d, depth, marks, [group], outer=d, boss=not one.inside)
    return list(found.values())


def _reasons(part: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    rows: list[tuple[str, dict[str, Any]]] = []
    for port in part["ports"]:
        for kind in ("datum", "fit", "ra"):
            if port[kind]:
                # A slot has a width, and no diameter.
                wide = {"wide": True} if kind == "fit" and (port["hole"] or {}).get("long") else {}
                rows.append((kind, {**port[kind], **wide}))
        rows += [("control", control) for control in port["controls"]]
    order = {"datum": 0, "fit": 1, "control": 2, "ra": 3}
    alone = {repr(row): row for row in rows}
    ranked = sorted(alone.values(), key=lambda row: (order[row[0]], row[1].get("letter", "")))
    return ranked


def _is_sink(bevel: Bevel, holes: list[Holes]) -> bool:
    """True for the cone under a countersunk head: its callout says it, so it is no broken edge."""
    return bevel.about is not None and any(
        hole.head
        and hole.sink
        and abs(bevel.r - hole.head[0] / 2) < 0.05
        and any(_off(bevel.middle, spot, hole.out) < 0.05 for spot in hole.spots)
        for hole in holes
    )


def read_features(part: dict[str, Any], solid: Solid) -> Features:
    ports, snap = part["ports"], Snap(part)
    holes = planned_holes(ports)
    for bevel in solid.bevels:
        bevel.sink = _is_sink(bevel, holes)
    faces = [
        Face(np.array(port["at"], float), np.array(port["out"], float), _marks(port))
        for port in ports
        if not port["hole"] and not port["fit"] and _marks(port)
    ]
    for r, pieces in list(solid.fillets.items()):
        # The round ends of a slot are no corners.
        solid.fillets[r] = [one for one in pieces if not drilled_by(one, holes)]
    axis = _turned_axis(part, solid)
    steps: list[Round] = []
    marks: dict[int, Marks] = {}
    if axis:
        steps = [
            one
            for one in solid.rounds
            if abs(float(one.axis @ axis[0])) > 0.999 and _off(one.foot, axis[1], axis[0]) < SAME
        ]
        for k, one in enumerate(steps):
            marks[k] = _marks_for(one, _round_ports(ports))
        beside = [one for one in solid.rounds if not any(one is step for step in steps)]
        if any(abs(float(one.axis @ axis[0])) < 0.01 for one in beside):
            # The front looks at what stands across, so it is not cut: a bore has its size at the end.
            beside += [one for one in steps if one.inside]
        holes += _unplanned(solid, holes, snap, _round_ports(ports), beside)
    else:
        holes += _unplanned(solid, holes, snap, _round_ports(ports), solid.rounds)
    teeth = [one for one in part.get("features") or [] if one["kind"] == "teeth"]
    return Features(holes, faces, axis, steps, marks, _reasons(part), teeth)


def is_hole_floor(flat: Flat, holes: list[Holes]) -> bool:
    """True for the floor of a drilled hole or counterbore, and for what a slot is cut with: its callout says it."""
    for hole in holes:
        if abs(float(hole.out @ flat.out)) < 0.999 and not hole.long:
            continue
        reach = hole.widest / 2 + 0.05
        for spot in hole.spots:
            if all(_off(corner, spot, hole.out) < reach for corner in flat.corners):
                return True
    return False


def circle_start(spot: Vec, middle: Vec, u: Vec, v: Vec) -> float:
    """The angle of a hole on its bolt circle, as seen in a view."""
    way = spot - middle
    return math.degrees(math.atan2(float(way @ v), float(way @ u)))
