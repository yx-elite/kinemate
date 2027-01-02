"""Guided cylinders, stopper cylinders and rotary drives, drawn by us.

Every size in `s` comes from the maker's data sheet named in `stock-guided.ts`,
`stock-stopper.ts` and `stock-rotary.ts`.
What no data sheet says, such as the seams, the switch grooves and the plugs, is our own: the sizes
in capitals below.
"""

from __future__ import annotations

import math
from typing import Any

from build123d import (
    Axis,
    Box,
    Cylinder,
    Location,
    Part,
    Pos,
    Rectangle,
    RegularPolygon,
    Rot,
    Sketch,
    chamfer,
    extrude,
    fillet,
)

from .cylinders import SEAM, Sizes, air_hole, bar, groove, piston, rim
from .library import block
from .shapes import LOW

#: Room round a rod or a ring that turns in its housing.
FREE = 0.3
#: A cylinder that reaches into the face it opens.
OVER = 1.0


def _hole(d: float, deep: float, head: Any = None) -> Part:
    """A hole down from z = 0, with its wide start."""
    made = Pos(0, 0, -deep) * Cylinder(d / 2, deep + OVER, align=LOW)
    if head:
        made += Pos(0, 0, -head["depth"]) * Cylinder(head["d"] / 2, head["depth"] + OVER, align=LOW)
    return made


def _cut(made: Part, tools: list[Part]) -> Part:
    return made - Part(children=tools) if tools else made


def _rounded(w: float, h: float, r: float) -> Sketch:
    return fillet(Rectangle(w, h).vertices(), r)


def guided_cylinder_body(s: Sizes) -> Part:
    length, g = s["length"], s["g"]
    low, top = s["low"], s["top"]
    high, middle = top - low, (top + low) / 2
    made = Pos(0, middle, -length) * extrude(_rounded(s["w"], high, high * 0.07), length)
    ends = [f for f in made.faces().filter_by(Axis.Z)]
    made = chamfer([e for f in ends for e in f.edges()], 0.5)
    # The cylinder in the middle, closed at the rear, and the two guide bores right through.
    made -= bar(s["inside"], -length + g, -g) + bar(s["rod"] + FREE, -g - 1, 1)
    tools = [bar(s["rod"] + 5, -1.2, 1), bar(s["inside"] * 0.86, -length - 1, -length + 1)]
    for x in (-s["guides"] / 2, s["guides"] / 2):
        made -= Pos(x, 0) * bar(s["guide"] + FREE, -length - 1, 1)
        # The step a wiper stands in, at the front.
        tools.append(Pos(x, 0) * bar(s["guide"] + 3, -1.5, 1))
    for x in (-s["mountX"], s["mountX"]):
        for k, z in enumerate(s["rows"]):
            # Threaded from the mounting face, and a counterbore at its other end.
            tools.append(
                Location((x, low, -z), (90, 0, 0))
                * _hole(s["mountDrill"], high, s["centre"] if k == 0 else None)
            )
            tools.append(
                Location((x, top, -z), (-90, 0, 0)) * _hole(s["sink"]["d"], s["sink"]["depth"])
            )
    rear = s["rearDrill"], s["rearDeep"]
    for y in s["rearY"]:
        for side in (-1, 1):
            tools.append(Location((side * s["rearX"], y, -length), (180, 0, 0)) * _hole(*rear))
            for z in s["rows"]:
                tools.append(Location((side * s["w"] / 2, y, -z), (0, side * 90, 0)) * _hole(*rear))
    pin = s["pin"]["d"], s["pin"]["depth"]
    for side in (-1, 1):
        tools.append(Location((side * s["pinX"], s["pinY"], -length), (180, 0, 0)) * _hole(*pin))
        for z in s["rows"][:2]:
            tools.append(
                Location((side * s["w"] / 2, s["pinY"], -z), (0, side * 90, 0)) * _hole(*pin)
            )
    turned = Rot(0, 0, 90)
    for z in (-s["portAt"], -length + s["portRear"]):
        tools.append(Pos(s["portOff"], 0, z) * turned * air_hole(s, top, 0))
    for x in (-5.5, 5.5):
        tools.append(Pos(x, 0, 0) * turned * groove(top, -length - 1, 1))
    return _cut(made, tools)


def guided_cylinder_plate(s: Sizes) -> Part:
    low, top, z0, z1 = s["low"], s["top"], s["from"], s["to"]
    high = top - low
    plate = Pos(0, (top + low) / 2, z0) * extrude(_rounded(s["w"], high, high * 0.07), z1 - z0)
    made = chamfer([e for f in plate.faces().filter_by(Axis.Z) for e in f.edges()], 0.5)
    for x in s["holeX"] * -1, s["holeX"]:
        for y in s["holeY"]:
            made -= Pos(x, y, z1) * _hole(s["drill"], z1 - z0 + OVER, s["centre"])
    inner, outer = piston(s)
    made += bar(s["rod"], inner + 1, z0 + 1) + bar(s["inside"] - 0.2, inner, outer)
    end = -s["length"] - s["behind"]
    for x in (-s["guides"] / 2, s["guides"] / 2):
        made += Pos(x, 0) * rim(bar(s["guide"], end, z0 + 1), 0.8, end)
    # The screws that hold the three rods, sunk in the plate's face.
    for x, d in ((0, s["rod"]), (s["guides"] / 2, s["guide"]), (-s["guides"] / 2, s["guide"])):
        ring = bar(d * 0.8, z1 - 0.6, z1 + 1, d * 0.8 - 0.8)
        key = Pos(x, 0, z1 - 2) * extrude(RegularPolygon(d * 0.17, 6, major_radius=False), 3)
        made -= Pos(x, 0) * ring + key
    return made


def stopper_cylinder_body(s: Sizes) -> Part:
    half, high, long, barrel = s["w"] / 2, s["flangeHigh"], s["long"], s["barrel"] / 2
    made = extrude(_rounded(2 * half, 2 * half, 9), high)
    made = chamfer([e for f in made.faces().filter_by(Axis.Z) for e in f.edges()], 0.6)
    tube = Pos(0, 0, -long) * extrude(_rounded(2 * barrel, 2 * barrel, 6), long + 1)
    tube += block(barrel - 1, barrel + s["rib"], -s["portOff"] - 8, s["portOff"] + 8, -long, 1)
    # A fine seam where the end cap starts, and two switch grooves in each of the other sides.
    wide, deep = SEAM
    cap = Pos(0, 0, -long + 9)
    tube -= cap * (
        Box(4 * barrel, 4 * barrel, wide, align=LOW)
        - Box(2 * (barrel - deep), 2 * (barrel - deep), wide, align=LOW)
        - block(barrel - 1, barrel + 20, -barrel, barrel, 0, wide)
    )
    for turn in (90, 180, 270):
        for y in (-barrel * 0.5, barrel * 0.5):
            tube -= Rot(0, 0, turn) * Pos(0, y) * groove(barrel, -long - 1, -0.5)
    made += tube
    made -= bar(s["bore"], -long + 9, 0) + bar(s["rod"] + FREE, -1, high + 1)
    made -= Pos(-s["guide"], 0) * bar(10 + FREE, -2 * s["stroke"] + 4, high + 1)
    tools = [bar(s["rod"] + 5, high - 1.2, high + 1)]
    for x in (-s["holes"], s["holes"]):
        for y in (-s["holes"], s["holes"]):
            tools.append(Pos(x, y, high) * _hole(s["hole"], high + OVER, s["sink"]))
            tools.append(Pos(x, y) * Rot(180, 0, 0) * _hole(s["sink"]["d"], s["sink"]["depth"]))
    for y in (-s["portOff"], s["portOff"]):
        tools.append(Pos(0, 0, s["portAt"]) * air_hole(s, half, y, s["portOff"] - 0.3))
    return _cut(made, tools)


def _across(d: float, wide: float) -> Part:
    """A round bar along y, in the middle."""
    return Rot(90, 0, 0) * Cylinder(d / 2, wide)


def stopper_cylinder_head(s: Sizes) -> Part:
    low, x, pivot, arm = s["head"], s["pivotX"], s["pivot"], s["arm"]
    wide, between, d = s["wide"], s["between"], s["roller"]
    made = rim(
        bar(s["bore"] - 0.2, -s["flangeHigh"] - 12, -s["flangeHigh"] - 2), 0.5, -s["flangeHigh"] - 2
    )
    made += bar(s["rod"], -s["flangeHigh"] - 4, low + 1)
    made += Pos(-s["guide"], 0) * bar(10, -s["flangeHigh"] - s["stroke"] + 8, low + 4)
    # The foot of the head, from the guide rod to under the pivot, and a cheek on each side of the lever.
    back = -s["guide"] - 8
    made += block(back, x + 8, -between * 0.7, between * 0.7, low, low + 9)
    made += bar(s["rod"] + 4, low, low + 9)
    cheek = (wide - between) / 2 - 1.5
    for side in (-1, 1):
        y = side * (between / 2 + 1 + cheek / 2)
        plate = Pos(0, y, 0) * block(x - 9, x + 9, -cheek / 2, cheek / 2, low + 1, pivot)
        made += plate + Pos(x, y, pivot) * _across(18, cheek)
    made += Pos(x, 0, pivot) * _across(8, wide + 3)
    # The lever, as it waits: a tongue over the shock absorber, and an arm up to the rollers.
    lean = Pos(x, 0, pivot) * Rot(0, s["leans"], 0)
    body = between - 2
    made += lean * (block(-6, 6, -body / 2, body / 2, 0, arm) + _across(15, body))
    made += lean * Pos(0, 0, arm) * _across(12, body)
    made += lean * Pos(0, 0, arm) * _across(7, wide + 2)
    for side in (-1, 1):
        made += (
            lean * Pos(0, side * (between + s["rollerWide"]) / 2, arm) * _across(d, s["rollerWide"])
        )
    # The damper's rod, which the tongue presses.
    made += bar(9, low + 8, pivot - 3) + block(-4.5, x, -4, 4, pivot - 7, pivot - 1)
    return made


def _housing(s: Sizes) -> Part:
    """The barrel in the middle and a cover at each end, a little slimmer, with a fine seam between."""
    w, h, half = s["w"], s["housing"], s["long"] / 2
    made = Part()
    for x0, x1, wide in (
        (-half, half, w),
        (-half - s["cover"], -half + 1, s["coverW"]),
        (half - 1, half + s["cover"], s["coverW"]),
    ):
        face = _rounded(wide, h, min(h * 0.14, 9))
        made += Pos(x0, 0, h / 2) * Rot(0, 0, 90) * Rot(90, 0, 0) * extrude(face, x1 - x0)
    wide, deep = SEAM
    for x in (-half, half):
        outside = Pos(x, 0, -1) * Box(wide, 2 * w, h + 2, align=LOW)
        inside = Pos(x, 0, deep) * Box(2, s["coverW"] - 2 * deep, h - 2 * deep, align=LOW)
        made -= outside - inside
    return made


def rotary_drive_body(s: Sizes) -> Part:
    h, half = s["housing"], s["long"] / 2 + s["cover"]
    made = _housing(s)
    # The ring the flange lies on, and the room its hub turns in.
    made += bar(s["flange"] - 2, h - 1, s["h"])
    made -= bar(s["ring"] + 2 * FREE, s["h"] - s["hub"] - FREE, s["h"] + 1)
    made -= bar(s["through"] + 4, -1, s["h"])
    tools = []
    mount = s["mount"]
    for side in (-1, 1):
        x = side * s["mountX"]
        centre = {"d": mount["d"], "depth": mount["deep"]}
        tools.append(Location((x, 0, 0), (180, 0, 0)) * _hole(mount["drill"], h, centre))
        tools.append(Pos(x, 0, h) * _hole(s["sink"]["d"], s["sink"]["depth"], centre))
        for z in (h * 0.2, h * 0.8):
            for y in (-1, 1):
                # The cover screws.
                out = Location((side * half, y * (s["coverW"] / 2 - h * 0.2), z), (0, side * 90, 0))
                ring = bar(h * 0.18, -0.5, 1, h * 0.18 - 0.8)
                tools.append(out * ring)
                tools.append(
                    out
                    * Pos(0, 0, -2)
                    * extrude(RegularPolygon(h * 0.045, 6, major_radius=False), 3)
                )
        # A switch groove along each long side.
        long = Rot(0, 0, side * 90) * Location((0, 0, h / 2), (90, 0, 0))
        tools.append(long * groove(s["w"] / 2, -half - 1, half + 1))
    tools += [Pos(x, y, h) * _hole(s["pin"]["d"], s["pin"]["depth"]) for x, y in s["pins"]]
    extra = s["extraHole"]
    tools += [Pos(x, y, h) * _hole(extra["d"], extra["depth"]) for x, y in s["extra"]]
    for y in (-s["portOff"], s["portOff"]):
        tools.append(Rot(0, 0, 180) * Pos(0, 0, s["portAt"]) * air_hole(s, half, y))
    made = _cut(made, tools)
    # The two shock absorbers, each with its nut.
    d, out = s["absorber"], s["absorberOut"]
    for y in (-s["absorbers"], s["absorbers"]):
        high = min(8.0, d * 0.35)
        long = rim(bar(d, -2, out), 1, out) - bar(d + 2, high + 1, high + 2, d - 1.6)
        key = extrude(
            RegularPolygon(min(d * 0.62, s["absorbers"] - 0.5), 6, major_radius=False), high
        )
        long += key - bar(d * 0.4, out - 3, out + 1)
        made += Location((half, y, s["h"] / 2), (0, 90, 0)) * long
    return made


def rotary_drive_flange(s: Sizes) -> Part:
    out, hole, more = s["out"], s["hole"], s["more"]
    made = rim(bar(s["flange"], 0, out - s["step"]), 0.4, out - s["step"])
    made += bar(s["ring"], -s["hub"], out)
    centre = s["centre"]
    made -= bar(s["through"], -s["hub"] - 1, out + 1)
    made -= bar(centre["d"], out - centre["depth"], out + 1)
    seat = _hole(hole["drill"], s["deep"], {"d": hole["d"], "depth": hole["deep"]})
    plain = _hole(more["drill"], more["deep"])
    tools = []
    for k, tool in [(0, seat), (1, seat), (2, seat), (3, seat), (0.5, plain), (2.5, plain)]:
        way = math.radians(90 * k)
        tools.append(
            Pos(math.cos(way) * s["circle"] / 2, math.sin(way) * s["circle"] / 2, out) * tool
        )
    return _cut(made, tools)
