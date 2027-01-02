"""What screws into the air connections of a drive, drawn from its numbers.

Its seal lies on z = 0 and its thread goes along -z. A tube goes in along +x, or from above where the
fitting is straight. What a maker's sheet doesn't say, such as a knurl or a groove, is our own.
"""

from typing import Any

from build123d import Cylinder, Part, Pos, RegularPolygon, Rot, extrude

from .cylinders import bar, rim
from .library import block
from .shapes import LOW

Sizes = dict[str, Any]

#: The ring one pushes to let a tube go: how long it is, and how much slimmer than its connector.
RING, SLIM = 1.6, 0.74


def _nut(flats: float, z0: float, z1: float) -> Part:
    return Pos(0, 0, z0) * extrude(RegularPolygon(flats / 2, 6, major_radius=False), z1 - z0)


def _socket(s: Sizes, low: float, high: float) -> Part:
    """A push-in connector along +z from `low` to `high`, with the hole its tube goes in."""
    made = rim(bar(s["wide"], low, high - RING), 0.5, high - RING)
    made += rim(bar(s["wide"] * SLIM, low, high), 0.3, high)
    return made - bar(s["tube"], high - 1.8 * s["tube"], high + 1)


def _flow_control(s: Sizes) -> Part:
    """The round body, its hexagon, and the screw with a slot that sets how much air goes out."""
    high, flats = s["high"], s["flats"]
    nut = high - flats * 0.85
    made = rim(bar(s["body"], 0, nut - 0.6), 0.5, nut - 0.6)
    made += bar(flats * 0.8, 0, nut) + _nut(flats, nut, high - flats * 0.3)
    made += rim(bar(flats * 0.55, 0, high), 0.3, high)
    slot = flats * 0.09
    return made - block(-flats, flats, -slot, slot, high - 1.2, high + 1)


def _elbow(s: Sizes) -> Part:
    """A hexagon over the seal, and the body that turns on it."""
    nut = min(s["flats"] * 0.55, s["axis"] - s["wide"] / 2 - 0.3)
    made = _nut(s["flats"], 0.8, nut) + bar(s["flats"] * 0.95, 0, 1)
    made += bar(min(s["wide"], s["body"]) * 0.96, nut - 0.5, s["axis"])
    return made + Pos(0, 0, s["axis"]) * rim(
        bar(min(s["wide"], s["body"]) * 0.96, -1, s["wide"] / 2), 0.8, s["wide"] / 2
    )


def _straight(s: Sizes) -> Part:
    """A hexagon over the seal, and the connector in it."""
    nut = min(s["flats"] * 0.55, s["high"] * 0.5)
    round_ = {**s, "wide": min(s["wide"], s["flats"]) * 0.94}
    return bar(s["flats"] * 0.95, 0, 1) + _nut(s["flats"], 0.8, nut) + _socket(round_, 0, s["high"])


def _plug(s: Sizes) -> Part:
    made = rim(bar(s["wide"], 0, s["high"]), 0.4, s["high"])
    if "key" not in s:
        return made
    return made - _nut(s["key"], s["high"] - min(s["key"] * 0.6, s["high"] * 0.7), s["high"] + 1)


def _silencer(s: Sizes) -> Part:
    """A round body with rings, a little slimmer at its end."""
    wide, high = s["wide"], s["high"]
    made = bar(wide * 0.8, 0, high * 0.1 + 1) + rim(bar(wide, high * 0.1, high), wide * 0.12, high)
    for k in range(5):
        z = high * (0.25 + 0.12 * k)
        made -= bar(wide + 2, z, z + high * 0.04, wide * 0.88)
    return made


FORMS = {
    "flow_control": _flow_control,
    "elbow": _elbow,
    "straight": _straight,
    "plug": _plug,
    "silencer": _silencer,
}


def air_fitting(s: Sizes) -> Part:
    made = FORMS[s["form"]](s)
    if "reach" in s:
        made += Pos(0, 0, s["axis"]) * Rot(0, 90, 0) * _socket(s, 0, s["reach"])
    # The thread fills its drilled hole, as every screw here does.
    return made + Pos(0, 0, -s["inside"]) * Cylinder(s["drill"] / 2, s["inside"] + 0.5, align=LOW)
