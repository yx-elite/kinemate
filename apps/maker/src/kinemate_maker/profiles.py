"""Aluminium profiles and what joins them, drawn by us from the numbers on the maker's public drawings.

Each section is one closed outline of straight lines and arcs, so nothing is cut and its area is the real one. A corner of an
outline is (x, y, r): r rounds it.
"""

from __future__ import annotations

import math
from typing import Any

from build123d import (
    Axis,
    BuildLine,
    Circle,
    Cone,
    Face,
    Line,
    Part,
    Plane,
    Polygon,
    Pos,
    Rectangle,
    RegularPolygon,
    Rot,
    Sketch,
    SlotCenterToCenter,
    SlotOverall,
    ThreePointArc,
    chamfer,
    extrude,
    make_face,
)

from .cylinders import bar
from .cylinders import rim as _rim
from .library import block
from .shapes import LOW

Sizes = dict[str, Any]
Corner = tuple[float, float, float]


def outline(corners: list[Corner]) -> Face:
    """A closed outline with its corners rounded."""
    ends = []
    for k, (x, y, r) in enumerate(corners):
        ways = []
        for other in (corners[k - 1], corners[(k + 1) % len(corners)]):
            dx, dy = other[0] - x, other[1] - y
            far = math.hypot(dx, dy)
            ways.append((dx / far, dy / far))
        (ax, ay), (bx, by) = ways
        half = math.acos(max(-1.0, min(1.0, ax * bx + ay * by))) / 2
        if r == 0 or half > math.pi / 2 - 1e-6:
            ends.append(((x, y), None, (x, y)))
            continue
        back, mid = r / math.tan(half), r / math.sin(half) - r
        mx, my = ax + bx, ay + by
        size = math.hypot(mx, my)
        ends.append(
            (
                (x + ax * back, y + ay * back),
                (x + mx / size * mid, y + my / size * mid),
                (x + bx * back, y + by * back),
            )
        )
    with BuildLine() as lines:
        for k, (start, middle, end) in enumerate(ends):
            if middle:
                ThreePointArc(start, middle, end)
            to = ends[(k + 1) % len(ends)][0]
            if math.dist(end, to) > 1e-6:
                Line(end, to)
    return make_face(lines.line).face()


def _whole(quarter: list[Corner]) -> list[Corner]:
    """A quarter of an outline, from the x side round to the y side, mirrored to a whole one."""
    turned = [(-x, y, r) for x, y, r in reversed(quarter)]
    half = quarter + turned
    return half + [(x, -y, r) for x, y, r in reversed(half)]


def section(s: Sizes) -> Sketch:
    """The cut through a profile, its middle at the origin. The catalogue of `packages/make` says what its corners mean."""
    made, w, d, step = s["section"], s["w"], s["d"], s["cell"]
    half = made["slot"]
    edge: list[Corner] = []
    for turn, (wide, high) in enumerate(((w, d), (d, w), (w, d), (d, w))):
        c, s = ((1, 0), (0, 1), (-1, 0), (0, -1))[turn]
        side: list[Corner] = []
        # From the right corner to the left one, along the face that looks out of +y.
        for k in reversed(range(round(wide / step))):
            at = (k - (wide / step - 1) / 2) * step
            out = high / 2 - step / 2
            side += [(at + x, out + y, r) for x, y, r in reversed(half)]
            side += [(at - x, out + y, r) for x, y, r in half]
        side.append((-wide / 2, high / 2, made["r"]))
        edge += [(c * x - s * y, s * x + c * y, r) for x, y, r in side]
    faces = [outline(edge)]
    holes: list[Any] = []
    for x in [(k - (w / step - 1) / 2) * step for k in range(round(w / step))]:
        for y in [(k - (d / step - 1) / 2) * step for k in range(round(d / step))]:
            holes.append(Pos(x, y) * Circle(made["core"] / 2))
    for sx in (-1, 1):
        for sy in (-1, 1):
            if "hole" in made:
                inset, wide = made["hole"]
                holes.append(Pos(sx * (w / 2 - inset), sy * (d / 2 - inset)) * Circle(wide / 2))
            if "corner" in made:
                spots = [(sx * (w / 2 + x), sy * (d / 2 + y), r) for x, y, r in made["corner"]]
                holes.append(outline(spots))
    if "middle" in made:
        holes.append(outline(_whole(made["middle"])))
    return Sketch() + faces[0] - holes


def profile(s: Sizes) -> Part:
    return _prism(section(s), 0, s["length"])


def _prism(face: Any, low: float, high: float) -> Part:
    """A face made solid between two heights, whichever way round it was drawn."""
    return Pos(0, 0, low) * extrude(face, high - low, dir=(0, 0, 1))


def _along(face: Any, length: float) -> Part:
    """A face drawn as (across, out), made as long as `length` about the middle of the slot's way, x."""
    return Plane.YZ * _prism(face, -length / 2, length / 2)


def _rhombus(x: float, y: float, r: float) -> Face:
    """A rectangle with two opposite corners rounded, so that it turns in a slot one way until its sides meet."""
    return outline([(x, -y, r), (x, y, 0), (-x, y, r), (-x, -y, 0)])


def slot_nut(s: Sizes) -> Part:
    """z = 0 is the profile's face, and the slot goes along x. The thread is at the origin."""
    lip, neck, wide, high = s["lip"], s["neck"], s["wide"], s["high"]
    top, half = -lip + neck, s["mouthWide"] / 2
    low, length = top - high, s["long"]
    if s["type"] == "rhombus":
        # It goes in through the mouth and is turned by a quarter: two of its corners are round, so that it turns one way.
        x = wide / 2
        body = Polygon(
            (-x, -lip),
            (x, -lip),
            (x, -lip - s["straight"]),
            (x - s["slope"], low),
            (s["slope"] - x, low),
            (-x, -lip - s["straight"]),
            align=None,
        )
        made = _along(body, length)
        made &= _prism(_rhombus(half, x, s["turn"]), low - 1, 0)
        made += _prism(_rhombus(half, half, half * 0.8), -lip - 0.5, top)
        return made - bar(s["drill"], low - 1, 1)
    flat = s["flat"] / 2
    body = Polygon(
        (-wide / 2, -lip),
        (wide / 2, -lip),
        (wide / 2, -lip - 0.6),
        (flat, low),
        (-flat, low),
        (-wide / 2, -lip - 0.6),
        align=None,
    )
    made = _along(body, length) + block(-length / 2, length / 2, -half, half, -lip - 0.5, top)
    made = Pos(s["offset"], 0, 0) * made
    if s["type"] == "half_round":
        # A ball under a spring keeps it where it was pushed to.
        ball = s["ball"]
        made += Pos(s["offset"] + length / 4, 0, 0) * _rim(
            bar(ball * 2.4, low - ball, low + 0.5), ball * 0.8, low - ball
        )
    else:
        leaf = Polygon(
            (flat, low + 0.5),
            (flat + 0.6, low + 0.5),
            (0.3 - flat, low - s["ball"]),
            (-0.3 - flat, low - s["ball"]),
            align=None,
        )
        made += _along(leaf, length * 0.6)
    return made - bar(s["drill"], low - 1, 1)


def hammer_bolt(s: Sizes) -> Part:
    """The head in the slot, turned by a quarter, its thread out of the profile."""
    lip, wide, half = s["lip"], s["wide"] / 2, s["mouthWide"] / 2
    low = -lip - s["headHigh"]
    head = Polygon(
        (-wide, -lip),
        (wide, -lip),
        (wide, low + 2),
        (wide - 2, low),
        (2 - wide, low),
        (-wide, low + 2),
        align=None,
    )
    made = _along(head, 2 * half)
    made &= _prism(_rhombus(half, wide, s["turn"]), low - 1, 0)
    made += _prism(_rhombus(half, half, half * 0.7), -lip - 0.1, -lip + 4)
    return made + bar(s["d"], -lip, s["length"] - lip)


def _sides(shape: Face, wide: float, thick: float) -> Part:
    """The same shape at both sides of an L, looked at along y."""
    made = Part()
    for y in (-wide / 2, wide / 2 - thick):
        made += Plane((0, y, 0), x_dir=(1, 0, 0), z_dir=(0, -1, 0)) * _prism(shape, -thick, 0)
    return made


def _both(tool: Part) -> list[Part]:
    """A tool for the leg along x, and the same for the leg along z."""
    return [tool, Rot(0, -90, 0) * Rot(180, 0, 0) * tool]


def gusset(s: Sizes) -> Part:
    """An L with a wall at each side. Its legs lie on z = 0, along +x, and on x = 0, along +z. Its tongues go into the slots."""
    leg, thick, wide, wall, end = s["leg"], s["thick"], s["w"], s["wall"], s["end"]
    bow = s["bow"]
    side = (
        [
            (0, 0, 0),
            (leg, 0, 0),
            (leg, end, 3),
            (bow, end, 0),
            (end, bow, 0),
            (end, leg, 3),
            (0, leg, 0),
        ]
        if bow
        else [(0, 0, 0), (leg, 0, 0), (leg, end, 0), (end, leg, 0), (0, leg, 0)]
    )
    made = _sides(outline(side), wide, wall)
    made += block(0, leg, -wide / 2, wide / 2, 0, thick) + block(
        0, thick, -wide / 2, wide / 2, 0, leg
    )
    if s["edge"]:
        made = chamfer(
            made.edges().filter_by(Axis.Y).sort_by(lambda e: e.center().X + e.center().Z)[0],
            s["edge"],
        )
    near, far = s["holeFrom"], s["holeTo"]
    opening = Pos((near + far) / 2, 0) * _prism(
        SlotCenterToCenter(far - near, s["hole"]), -1, thick + 1
    )
    if s["ears"]:
        opening += Pos(far, 0) * Rot(0, 0, 90) * _prism(SlotOverall(*s["ears"]), -1, thick + 1)
    made -= _both(opening)
    for x0, x1 in s["tongues"]:
        made += _both(block(x0, x1, -s["tongue"] / 2, s["tongue"] / 2, -s["tongueHigh"], 0.5))
    return made


def angle_bracket(s: Sizes) -> Part:
    """An L with round ends and a countersunk hole in each leg, and a rib at each side."""
    leg, thick, wide, at, rib = s["leg"], s["thick"], s["w"], s["at"], s["wall"]
    plate = outline(
        [
            (0, -wide / 2, 0),
            (leg, -wide / 2, wide / 2 - 0.01),
            (leg, wide / 2, wide / 2 - 0.01),
            (0, wide / 2, 0),
        ]
    )
    sink = Pos(at, 0, 0) * (
        bar(s["hole"], -1, thick + 1)
        + Pos(0, 0, thick - s["sink"])
        * Cone(s["hole"] / 2, s["head"] / 2, s["sink"] + 0.01, align=LOW)
    )
    made = Part()
    for one in _both(_prism(plate, 0, thick)):
        made += one
    made += _sides(
        Polygon((0, 0), (at, 0), (at, thick), (thick, at), (0, at), align=None).face(), wide, rib
    )
    return made - _both(sink)


def interior_bracket(s: Sizes) -> Part:
    """An L that lies inside two slots: one under z = 0 along +x, one behind x = 0 along +z. A grub screw in each leg holds it."""
    lip, neck, high = s["lip"], s["neck"], s["thick"]
    half, wide, floor = s["mouthWide"] / 2, s["wide"] / 2, s["flat"] / 2
    shoulder, low = -lip, neck - lip - high
    face = Polygon(
        (-half, shoulder + neck),
        (-half, shoulder),
        (-wide, shoulder),
        (-wide, shoulder - s["straight"]),
        (-floor, low),
        (floor, low),
        (wide, shoulder - s["straight"]),
        (wide, shoulder),
        (half, shoulder),
        (half, shoulder + neck),
        align=None,
    )
    made = Part()
    for leg, tool in ((s["legX"], 0), (s["legZ"], 1)):
        arm = Plane.YZ * _prism(face, low + s["wing"], low + leg)
        # Only the narrow middle goes through the corner, where the two slots meet.
        arm += block(low, leg + low, -half, half, low, shoulder + neck)
        made += _both(arm)[tool]
    for at, tool in ((s["atX"], 0), (s["atZ"], 1)):
        made -= _both(Pos(at + low, 0, 0) * bar(s["drill"], low - 1, 1))[tool]
    return made


def profile_fastener(s: Sizes) -> Part:
    """The spring plate that lies behind the lips of one profile, with the screw that goes into the end of the other, at z < 0."""
    lip, thick, half = s["lip"], s["thick"], s["mouthWide"] / 2
    made = _prism(Rectangle(s["long"], s["wide"]), lip, lip + thick)
    way = s["over"] / 2
    for side in (0, 180):
        loop = Polygon(
            (way - 1.6, lip + thick),
            (way, lip + thick - 2),
            (way, lip + thick - s["deep"] + 2),
            (way - 1.6, lip + thick - s["deep"]),
            (way - 3, lip + thick - s["deep"]),
            (way - 3, lip + 0.2),
            (way - 4.5, lip),
            (way - 4.5, lip + thick),
            align=None,
        )
        made += Rot(0, 0, side) * (Plane.XZ * _prism(loop, -half, half))
    head = bar(s["head"], lip + thick, lip + thick + s["headHigh"])
    # A wide edge, so that the head goes down in the narrow foot of a 30 mm slot too.
    made += _rim(head, 2.2, lip + thick + s["headHigh"])
    made += bar(s["d"], lip + thick - s["length"], lip + thick + 0.1)
    top = lip + thick + s["headHigh"]
    return made - _prism(RegularPolygon(s["key"] / 2, 6, major_radius=False), top - 2.5, top + 1)


def end_cap(s: Sizes) -> Part:
    """A cover over the cut end, held by a peg in each core."""
    w, d, step = s["w"], s["d"], s["cell"]
    made = _prism(
        outline(
            [(w / 2, -d / 2, 4.5), (w / 2, d / 2, 4.5), (-w / 2, d / 2, 4.5), (-w / 2, -d / 2, 4.5)]
        ),
        0,
        s["thick"],
    )
    made = chamfer(made.faces().sort_by(Axis.Z)[-1].edges(), 1)
    for x in [(k - (w / step - 1) / 2) * step for k in range(round(w / step))]:
        for y in [(k - (d / step - 1) / 2) * step for k in range(round(d / step))]:
            made += Pos(x, y, 0) * bar(s["peg"], -s["pegLong"], 0.5)
    return made
