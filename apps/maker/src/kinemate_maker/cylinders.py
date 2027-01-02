"""Air cylinders to ISO 15552 and ISO 21287, drawn by us.

Every size in `s` comes from the maker's data sheet or is marked as our own beside it in `stock.ts`.
What no data sheet says, such as the form of the covers and of the switch grooves, is our own too:
the sizes in capitals below.
"""

from __future__ import annotations

import math
from typing import Any

from build123d import (
    Box,
    Circle,
    Cone,
    Cylinder,
    GeomType,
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

from .library import block
from .shapes import LOW, drill

Sizes = dict[str, Any]

#: The groove of a position switch: how wide it opens, how wide it is inside, its lips and its depth.
GROOVE = (4.0, 6.6, 1.4, 4.4)
#: How far the barrel stands back from the covers, so they show as parts of their own.
BACK = 0.8
#: The line between the covers and the barrel of a compact cylinder, whose outlines are the same.
SEAM = (0.4, 0.3)


def bar(d: float, z0: float, z1: float, bore: float = 0) -> Part:
    made = Pos(0, 0, z0) * Cylinder(d / 2, z1 - z0, align=LOW)
    return made - Pos(0, 0, z0) * Cylinder(bore / 2, z1 - z0, align=LOW) if bore else made


def rim(made: Part, width: float, z: float) -> Part:
    """Chamfers the outer round edge at height `z`."""
    edges = [e for e in made.edges().filter_by(GeomType.CIRCLE) if abs(e.center().Z - z) < 1e-4]
    return chamfer([max(edges, key=lambda e: e.radius)], width)


def drilled(made: Part, ports: list[dict[str, Any]]) -> Part:
    size = made.bounding_box()
    return drill(made, ports, {"from": [*size.min], "to": [*size.max]})


def _up(face: Any, z0: float, z1: float) -> Part:
    return Pos(0, 0, z0) * extrude(face, z1 - z0)


def _corners(s: Sizes) -> list[tuple[float, float]]:
    h = s["tg"] / 2
    return [(x, y) for x in (-h, h) for y in (-h, h)]


def piston(s: Sizes) -> tuple[float, float]:
    """Where the piston stands with the rod drawn in: it fills what the covers and the stroke leave."""
    low = -s["length"] + s["g"]
    return low, low + s["length"] - s["stroke"] - 2 * s["g"]


def groove(half: float, z0: float, z1: float) -> Part:
    """A switch groove in the side at +x, open at both of its ends."""
    opens, inside, lips, deep = GROOVE
    return block(half - lips - 0.1, half + 1, -opens / 2, opens / 2, z0, z1) + block(
        half - deep, half - lips, -inside / 2, inside / 2, z0, z1
    )


def air_hole(s: Sizes, half: float, y: float, room: float = math.inf) -> Part:
    """An air connection in the side at x = `half`: the spot face, the thread's chamfer and its drill.

    `room`: how wide the spot face may be, from its middle.
    """
    d, outer = s["portDrill"], s["portD"]
    # Wide enough for the round body of a fitting, also a small one.
    spot = max(outer * 0.72, 4.8)
    cut = Cylinder(min(spot, s["portAt"] - 0.4, room), 1.3, align=LOW)
    cut += Pos(0, 0, -0.6) * Cone(d / 2, outer / 2, 0.6, align=LOW)
    cut += Pos(0, 0, -s["portDeep"]) * Cylinder(d / 2, s["portDeep"], align=LOW)
    return Location((half - 0.3, y, 0), (0, 90, 0)) * cut


def _port(s: Sizes, z: float, y: float) -> Part:
    return Pos(0, 0, z) * air_hole(s, s["e"] / 2, y)


def _cushion(s: Sizes, z: float, y: float) -> tuple[Part, Part]:
    """The screw that sets the cushioning: its hole in the side at +x, and the slotted screw in it."""
    d = s["cushion"]
    hole = Cylinder(d / 2, 4, align=LOW)
    screw = Cylinder(d / 2 - 0.35, 3, align=LOW)
    screw -= Pos(0, 0, 2.2) * Box(d, d * 0.16, 2, align=LOW)
    at = Location((s["e"] / 2 - 4 + 0.01, y, z), (0, 90, 0))
    return at * hole, at * (Pos(0, 0, -0.2) * screw)


def _mounts(made: Part, s: Sizes) -> Part:
    """The threads to mount it by, in both faces."""
    spots = _corners(s)
    ports = [
        {
            "spots": [[x, y, z] for x, y in spots],
            "out": [0, 0, out],
            "along": [1, 0, 0],
            "hole": {"d": s["mountDrill"], "depth": s["deep"], "head": s.get("mountHead") or None},
        }
        for z, out in ((0, 1), (-s["length"], -1))
    ]
    return drilled(made, ports)


def _hollow(made: Part, s: Sizes) -> Part:
    made -= bar(s["bore"], -s["length"] + s["g"], -s["g"])
    return made - bar(s["rod"] + 0.3, -s["g"] - 1, s.get("nose", 0) + 1)


def _wiper(s: Sizes, z: float) -> Part:
    """The groove round the rod that the wiper's lip stands in."""
    return bar(s["rod"] + 5, z - 1.2, z + 1, s["rod"] + 2)


def _cover(s: Sizes) -> Sketch:
    """A lobe round each screw, a round middle, and the flat side with the air connection."""
    e, h = s["e"], s["tg"] / 2
    lobe = e / 2 - h
    made = Sketch() + Circle(e * 0.47)
    for x, y in _corners(s):
        made += Pos(x, y) * Circle(lobe)
        made += (
            Pos(x * 0.82, y * 0.82)
            * Rot(0, 0, math.degrees(math.atan2(y, x)))
            * Rectangle(h * 0.4, lobe * 1.7)
        )
    return made + Pos(e / 4, 0) * Rectangle(e / 2, 2 * h)


def _barrel(s: Sizes) -> Part:
    length, g, half = s["length"], s["g"], s["e"] / 2 - BACK
    face = fillet(Rectangle(2 * half, 2 * half).vertices(), half - s["tg"] / 2 + 1)
    made = _up(face, -length + g, -g)
    for turn, at in (
        (0, 0.45),
        (0, -0.45),
        (90, 0.45),
        (90, -0.45),
        (180, 0),
        (270, 0.45),
        (270, -0.45),
    ):
        made -= (
            Rot(0, 0, turn) * Pos(half, at * half, 0) * block(-0.7, 1, -1.1, 1.1, -length + g, -g)
        )
    for turn in s["grooves"]:
        made -= Rot(0, 0, turn) * groove(half, -length + g, -g)
    return made


def cylinder_body(s: Sizes) -> Part:
    length, g, nose = s["length"], s["g"], s["nose"]
    made = _barrel(s)
    cover = _cover(s)
    made += _up(cover, -g, 0) + _up(cover, -length, -length + g)
    # The collar that centres it, and the slimmer cap of the rod's bearing on it.
    made += bar(s["spigot"], -1, s["spigotHigh"])
    if nose > s["spigotHigh"]:
        made += Pos(0, 0, s["spigotHigh"] - 0.01) * Cone(
            s["spigot"] / 2 - 0.3, s["spigot"] / 2 - 0.9, nose - s["spigotHigh"], align=LOW
        )
    made += bar(s["spigot"], -length - s["rearHigh"], -length + 1)
    made = _hollow(made, s)
    made -= _wiper(s, nose)
    made -= bar(s["spigot"] - 8, -length - s["rearHigh"] - 1, -length - s["rearHigh"] + 1.5)
    screws = None
    for z, side in ((0, -1), (-length, 1)):
        way = -1 if z == 0 else 1
        made -= _port(s, z + way * s["portAt"], side * s["portOff"])
        if s["cushion"]:
            hole, screw = _cushion(s, z + way * s["cushionAt"], -side * s["cushionOff"])
            made -= hole
            screws = screw if screws is None else screws + screw
        # The four cover screws: the ring round each head, and its key, ahead of the thread in it.
        for x, y in _corners(s):
            head = Pos(x, y, 0) * bar(s["coverHead"], z - 0.5, z + 0.5, s["coverHead"] - 0.7)
            key = Pos(x, y, z - s["keyDeep"]) * extrude(
                RegularPolygon(s["coverKey"] / 2, 6, major_radius=False), 2 * s["keyDeep"]
            )
            made -= head + key
    if screws is not None:
        made += screws
    return _mounts(made, s)


def cylinder_rod(s: Sizes) -> Part:
    low, high = piston(s)
    wh, tip = s["wh"], s["wh"] + s["am"]
    made = bar(s["rod"], low + 1, wh) + bar(s["bore"] - 0.2, low, high)
    made = rim(made, 0.6, wh)
    # The two flats for a key stand between the thread and the cap.
    flats = min(s["rod"] * 0.6, wh - s["nose"] - 1)
    made -= _flats(s, wh - flats, wh)
    thread = rim(bar(s["d"], wh - 1, tip), s["d"] * 0.08, tip)
    made += thread - bar(s["d"] + 2, wh, wh + 1.2, s["d"] - 1.6)
    if s["nut"]:
        made += _nut(s, wh)
    return made


def _flats(s: Sizes, z0: float, z1: float) -> Part:
    half, far = s["rodKey"] / 2, s["rod"]
    return block(-far, far, half, far, z0, z1 + 1) + block(-far, far, -far, -half, z0, z1 + 1)


def _nut(s: Sizes, z: float) -> Part:
    """The thin nut that locks what is screwed on the rod, with its corners turned off."""
    key, high = s["nutKey"], s["nut"]
    made = Pos(0, 0, z) * extrude(RegularPolygon(key / 2, 6, major_radius=False), high)
    wide = key * 0.47
    turned = Pos(0, 0, z) * Cone(wide, wide + high, high, align=LOW)
    turned &= Pos(0, 0, z) * Cone(wide + high, wide, high, align=LOW)
    return made & turned


def compact_cylinder_body(s: Sizes) -> Part:
    length, g, half = s["length"], s["g"], s["e"] / 2
    made = _up(fillet(Rectangle(2 * half, 2 * half).vertices(), s["e"] * 0.11), -length, 0)
    made = _hollow(made, s)
    for turn, at in s["grooves"]:
        made -= Rot(0, 0, turn) * Pos(0, at, 0) * groove(half, -length - 1, 1)
    wide, deep = SEAM
    for z in (-g, -length + g):
        outside = Pos(0, 0, z - wide / 2) * Box(3 * half, 3 * half, wide, align=LOW)
        inside = _up(
            fillet(
                Rectangle(2 * (half - deep), 2 * (half - deep)).vertices(), s["e"] * 0.11 - deep
            ),
            z - wide / 2,
            z + wide / 2,
        )
        made -= outside - inside
    made -= _wiper(s, 0)
    made -= _port(s, -s["portAt"], -s["portOff"]) + _port(s, -length + s["portAt"], s["portOff"])
    made -= bar(s["pin"], -length - 1, -length + s["pinDeep"])
    return _mounts(made, s)


def compact_cylinder_rod(s: Sizes) -> Part:
    low, high = piston(s)
    made = bar(s["rod"], low + 1, s["wh"]) + bar(s["bore"] - 0.2, low, high)
    made = rim(made, 0.5, s["wh"])
    made -= _flats(s, 1.0, s["wh"])
    return made - bar(s["drill"], s["wh"] - s["af"], s["wh"] + 1)
