"""Standard parts as plain outlines, drawn from the sizes the plan's list gives (packages/make/src/stock.ts).

Socket head screws and nuts come from bd_warehouse (Apache 2.0). The rest is ours: right outside sizes,
bores and mounting holes, and nothing copied from a maker's CAD file. Each stands in the frame its
ports are given in.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

from build123d import (
    Axis,
    Box,
    Cone,
    Cylinder,
    Part,
    Plane,
    Polygon,
    Polyline,
    Pos,
    RegularPolygon,
    Rot,
    ThreePointArc,
    chamfer,
    extrude,
    fillet,
    make_face,
    revolve,
)

from . import drives, profiles
from .cylinders import bar as _bar
from .cylinders import (
    compact_cylinder_body,
    compact_cylinder_rod,
    cylinder_body,
    cylinder_rod,
)
from .cylinders import drilled as _drilled
from .cylinders import rim as _rims
from .fittings import air_fitting
from .library import block
from .shapes import LOW

Sizes = dict[str, Any]


def _upright(w: float, d: float, z0: float, z1: float, round_by: float) -> Part:
    made = Pos(0, 0, z0) * Box(w, d, z1 - z0, align=LOW)
    return fillet(made.edges().filter_by(Axis.Z), round_by)


def _named_thread(s: Sizes) -> str:
    """bd_warehouse's name for a coarse thread, such as "M6-1"."""
    pitch = {
        "M3": "0.5",
        "M4": "0.7",
        "M5": "0.8",
        "M6": "1",
        "M8": "1.25",
        "M10": "1.5",
        "M12": "1.75",
        "M16": "2",
    }
    return f"{s['thread']}-{pitch[s['thread']]}"


def socket_screw(s: Sizes) -> Part:
    from bd_warehouse.fastener import SocketHeadCapScrew

    return Part() + SocketHeadCapScrew(_named_thread(s), s["length"], "iso4762", simple=True)


def _socket(key: float, deep: float, top: float) -> Part:
    """The hole for a hexagon key, from `top` down."""
    across = RegularPolygon(key / 2, 6, major_radius=False)
    return Pos(0, 0, top - deep) * extrude(across, deep + 1)


def _shank(s: Sizes, top: float = 0) -> Part:
    return _rims(_bar(s["d"], -s["length"], top), s["d"] / 12, -s["length"])


def button_screw(s: Sizes) -> Part:
    """A head like a slice of a ball, flat on top."""
    r, high = s["head"] / 2, s["high"]
    flat = s["key"] * 0.75
    line = Polyline((0, 0), (r, 0), (r, high * 0.08)) + Polyline((flat, high), (0, high), (0, 0))
    line += ThreePointArc((r, high * 0.08), ((r + flat) / 2 + r * 0.09, high * 0.66), (flat, high))
    head = Part() + revolve(Plane.XZ * make_face(line), Axis.Z)
    return head + _shank(s, 0.1) - _socket(s["key"], high * 0.62, high)


def countersunk_screw(s: Sizes) -> Part:
    """Its top lies in z = 0, and its rim is a little blunt."""
    wide, r, shank = s["sharp"] / 2, s["head"] / 2, s["d"] / 2
    land = wide - r
    head = _bar(s["head"], -land, 0)
    head += Pos(0, 0, -(wide - shank)) * Cone(shank, r, r - shank, align=LOW)
    return _shank(s) + head - _socket(s["key"], s["headDeep"] * 0.6, 0)


def hexagon_screw(s: Sizes) -> Part:
    head = extrude(RegularPolygon(s["width"] / 2, 6, major_radius=False), s["high"])
    # The corners are turned off at 30 degrees.
    top = s["width"] * 0.475
    turned = Cone(top + s["high"] * math.sqrt(3), top, s["high"], align=LOW)
    return (head & turned) + _shank(s, 0.1)


def set_screw(s: Sizes) -> Part:
    made = _rims(_shank(s), s["d"] / 12, 0)
    return made - _socket(s["key"], min(s["keyDeep"], s["length"] * 0.6), 0)


def spring_washer(s: Sizes) -> Part:
    """A split ring, pressed flat. The cut is a little oblique, and never in a main section."""
    gap = Rot(0, 0, 45) * Pos(s["outer"] / 2, 0, s["high"] / 2) * Rot(20, 0, 0)
    return _bar(s["outer"], 0, s["high"], s["bore"]) - gap * Box(
        s["outer"], s["high"] * 0.35, s["high"] * 3
    )


def hex_nut(s: Sizes) -> Part:
    from bd_warehouse.fastener import HexNut

    return Part() + HexNut(_named_thread(s), "iso4032", simple=True)


def flange_nut(s: Sizes) -> Part:
    """A hexagon on a flange whose top falls away at 20 degrees. It bears on `seat`, a little less than the flange is wide."""
    wide, rim, edge, high = s["width"], s["outer"] / 2, s["edge"], s["high"]
    fall = math.tan(math.radians(20))
    under = (s["outer"] - s["seat"]) / 2
    low = min(under * 0.5, edge * 0.5)
    made = Cone(s["seat"] / 2, rim, low, align=LOW) + _bar(s["outer"], low, edge)
    inner = s["d"] / 2 + 1
    made += Pos(0, 0, edge) * Cone(rim, inner, (rim - inner) * fall, align=LOW)
    # The corners of its free end are turned off at 30 degrees.
    top = wide * 0.475
    turned = Cone(top + high * math.sqrt(3), top, high, align=LOW)
    made += extrude(RegularPolygon(wide / 2, 6, major_radius=False), high) & turned
    return made - _bar(s["drill"], -1, high + 1)


def washer(s: Sizes) -> Part:
    return _bar(s["outer"], 0, s["high"], s["bore"])


def dowel_pin(s: Sizes) -> Part:
    """Led in at its lower end and a little round at its top. One with a thread has it in the top, to pull it out by."""
    length, c = s["length"], s["c"]
    lead = Cone(s["d"] / 2 - c * math.tan(math.radians(15)), s["d"] / 2, c, align=LOW)
    made = _rims(_bar(s["d"], c, length) + lead, s["d"] / 20, length)
    if s.get("thread"):
        made -= _bar(s["drill"], length - s["drillDeep"], length + 1)
        sink = (s["sink"] - s["drill"]) / 2
        made -= Pos(0, 0, length - sink) * Cone(s["drill"] / 2, s["sink"] / 2, sink, align=LOW)
    return made


def locating_pin(s: Sizes) -> Part:
    """Its shank goes down from z = 0, and its head up, led in over `cone`. The flattened one keeps `land` of its round on either side along
    y, and is cut back towards x, where the other pin is."""
    r, top = s["d"] / 2, s["long"]
    made = _bar(s["d"], 0, top - s["cone"])
    made += Pos(0, 0, top - s["cone"]) * Cone(
        r, r - s["cone"] * math.tan(math.radians(15)), s["cone"], align=LOW
    )
    if s["type"] == "diamond":
        # The flats start where the round that stays ends, and meet at 120 degrees.
        half = s["land"] / 2
        rim = math.sqrt(r**2 - half**2)
        slope = half + rim * math.tan(math.radians(30))
        side = [(half, r + 1), (half, rim), (slope, 0), (half, -rim), (half, -r - 1)]
        outline = Polygon(*side, *((-x, -y) for x, y in side), align=None)
        made &= Pos(0, 0, -1) * extrude(outline, top + 2, dir=(0, 0, 1))
    return made + _bar(s["shank"], -s["shankLong"], 0.01)


def ball_bearing(s: Sizes) -> Part:
    """Both rings and the seals between them, set back a little. One solid: the balls can't be seen."""
    wall = (s["outer"] - s["bore"]) / 2
    made = _bar(s["outer"], 0, s["width"], s["bore"])
    for z in (0, s["width"] - 0.6):
        made -= _bar(s["outer"] - wall * 0.5, z, z + 0.6, s["bore"] + wall * 0.5)
    return made


def shaft(s: Sizes) -> Part:
    length = s["length"]
    made = _rims(_rims(_bar(s["d"], 0, length), 1, 0), 1, length)
    if s["deep"]:
        d = {"M4": 3.3, "M5": 4.2, "M6": 5, "M8": 6.8, "M10": 8.5, "M12": 10.2}[s["thread"]]
        made -= _bar(d, -1, s["deep"]) + _bar(d, length - s["deep"], length + 1)
    return made


def flange_bushing(s: Sizes) -> Part:
    made = _bar(s["flange"], 0, s["thick"]) + _bar(s["outer"], s["thick"] - s["length"], s["thick"])
    made -= _bar(s["d"], s["thick"] - s["length"] - 1, s["thick"] + 1)
    for k in range(4):
        angle = math.radians(45 + 90 * k)
        at = (math.cos(angle) * s["circle"] / 2, math.sin(angle) * s["circle"] / 2, -1)
        made -= Pos(*at) * Cylinder(s["hole"] / 2, s["thick"] + 2, align=LOW)
    return made


def rail(s: Sizes) -> Part:
    half, w, h = s["length"] / 2, s["rw"] / 2, s["rh"]
    made = block(-half, half, -w, w, 0, h)
    for side in (-1, 1):
        made -= Pos(0, side * w, h * 0.62) * Rot(0, 90, 0) * Cylinder(h * 0.13, s["length"] + 2)
    n = s["n"]
    for k in range(n):
        at = Pos((k - (n - 1) / 2) * s["pitch"], 0, 0)
        made -= at * (_bar(s["hole"], -1, h + 1) + _bar(s["head"], h - s["sink"], h + 1))
    return made


def rail_carriage(s: Sizes) -> Part:
    half, w = s["l"] / 2, s["w"] / 2
    made = block(-half, half, -w, w, s["low"], s["h"])
    made = fillet(made.edges().filter_by(Axis.X).sort_by(Axis.Z)[-2:], 1.5)
    made -= block(-half - 1, half + 1, -s["rw"] / 2 - 0.3, s["rw"] / 2 + 0.3, 0, s["rh"] + 0.4)
    # The balls run in the rail's grooves: a slim rib on each side stands for them.
    for side in (-1, 1):
        made += (
            Pos(0, side * (s["rw"] / 2 + 0.3), s["rh"] * 0.62)
            * Rot(0, 90, 0)
            * Cylinder(s["rh"] * 0.1, s["l"] - 4)
        )
    x, y = s["gridX"] / 2, s["gridY"] / 2
    d = {"M4": 3.3, "M5": 4.2, "M6": 5}[s["thread"]]
    for at in ((x, y), (x, -y), (-x, y), (-x, -y)):
        made -= Pos(*at, 0) * _bar(d, s["h"] - s["deep"], s["h"] + 1)
    return made


def foot(s: Sizes) -> Part:
    d, plate = s["d"], s["plate"]
    made = _bar(plate, 0, 4) + Pos(0, 0, 4) * Cone(plate / 2, d * 0.9, 8, align=LOW)
    made += _bar(d, 10, s["high"] + s["up"])
    nut = extrude(RegularPolygon(s["nut"] / 2, 6, major_radius=False), s["nutHigh"])
    return made + Pos(0, 0, s["high"] - s["nutHigh"]) * nut


def sensor(s: Sizes) -> Part:
    made = _bar(s["d"], -s["length"], -2) + _bar(s["d"] - 1.2, -2.5, 0)
    return made + _bar(s["d"] * 0.45, -s["length"] - 6, -s["length"])


def _outline_body(s: Sizes) -> Part:
    made = _upright(s["w"], s["d"], 0, s["h"], 5)
    made = chamfer(made.faces().sort_by(Axis.Z)[-1].edges(), 2)
    h = s["base"] / 2
    d = {"M5": 4.2, "M6": 5, "M8": 6.8}[s["baseThread"]]
    hole = {"d": d, "depth": s["deep"], "head": None}
    spots = [[x, y, 0] for x in (-h, h) for y in (-h, h)]
    return _drilled(made, [{"spots": spots, "out": [0, 0, -1], "along": [1, 0, 0], "hole": hole}])


def _outline_flange(s: Sizes) -> Part:
    made = _bar(s["flange"], 0, s["out"]) + _bar(
        s["spigot"], s["out"] - 1, s["out"] + s["spigotHigh"]
    )
    d = {"M5": 4.2, "M6": 5, "M8": 6.8}[s["thread"]]
    for k in range(4):
        angle = math.radians(45 + 90 * k)
        at = (math.cos(angle) * s["circle"] / 2, math.sin(angle) * s["circle"] / 2, 0)
        made -= Pos(*at) * _bar(d, s["out"] - s["deep"], s["out"] + 1)
    return made


def rotary_drive_body(s: Sizes) -> Part:
    """By its `size` from the maker's sheet. An older plan names only its torque."""
    return drives.rotary_drive_body(s) if "size" in s else _outline_body(s)


def rotary_drive_flange(s: Sizes) -> Part:
    return drives.rotary_drive_flange(s) if "size" in s else _outline_flange(s)


def ball_nut(s: Sizes) -> Part:
    """A flange nut: two sides of its flange flat, its edges broken, and a plain bore where the balls run."""
    back = s["thick"] - s["length"]
    made = _rims(_bar(s["flange"], 0, s["thick"]), 0.5, s["thick"])
    keep = Pos(0, 0, -1) * Box(s["flange"], s["flat"], s["thick"] + 2, align=LOW)
    made = (made & keep) + _rims(_bar(s["body"], back, 1), 0.5, back)
    for angle in (-45, 0, 45, 135, 180, 225):
        at = [f(math.radians(angle)) * s["circle"] / 2 for f in (math.cos, math.sin)]
        made -= Pos(*at, 0) * _bar(s["hole"], -1, s["thick"] + 1)
    return made - _bar(s["bore"], back - 1, s["thick"] + 1)


DRAWN: dict[str, Callable[[Sizes], Part]] = {
    made.__name__: made
    for made in (
        socket_screw,
        button_screw,
        countersunk_screw,
        hexagon_screw,
        set_screw,
        spring_washer,
        hex_nut,
        flange_nut,
        washer,
        dowel_pin,
        locating_pin,
        ball_bearing,
        ball_nut,
        cylinder_body,
        cylinder_rod,
        compact_cylinder_body,
        compact_cylinder_rod,
        shaft,
        flange_bushing,
        rail,
        rail_carriage,
        profiles.profile,
        profiles.slot_nut,
        profiles.gusset,
        profiles.interior_bracket,
        profiles.profile_fastener,
        profiles.hammer_bolt,
        profiles.angle_bracket,
        profiles.end_cap,
        foot,
        sensor,
        drives.guided_cylinder_body,
        drives.guided_cylinder_plate,
        drives.stopper_cylinder_body,
        drives.stopper_cylinder_head,
        rotary_drive_body,
        rotary_drive_flange,
        air_fitting,
    )
}


def draw(item: str, sizes: Sizes) -> Part:
    made = DRAWN[item](sizes)
    solids = made.solids()
    if len(solids) != 1 or not made.is_valid:
        raise ValueError(f"the outline of {item} came out as {len(solids)} solids")
    return Part() + solids[0]
