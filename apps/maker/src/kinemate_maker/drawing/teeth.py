"""Teeth on a drawing, as ISO 2203 and ISO 14104 want them: the blank with its reference circle as a chain line, no hatching
in a cut tooth, and a table with what the shop cuts and measures them by."""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from ..gears import span_of
from .sheet import Box, Circle, Item, Layer, Line, Point, Sheet
from .views import Frame
from .words import SMALL, number, text

Json = dict[str, Any]
OVER = 2.0
"""How far a reference line stands out of the teeth, on the paper."""
ROW, LABEL, WIDE = 4.1, 35.0, 74.0


def teeth_lines(
    one: Json, look: Frame, scale: float, cut: float | None
) -> tuple[list[Item], list[Box]]:
    """The lines of one set of teeth in a view, and the places in a section where teeth stand: no hatching goes there."""
    at, axis, start = (np.array(one[key], float) for key in ("at", "axis", "start"))
    far = at + axis * (one["count"] * pitch(one) if one["form"] == "rack" else one["width"])

    def flat(point: np.ndarray) -> Point:
        u, v = look.flat(point)
        return u * scale, v * scale

    def along(a: np.ndarray, b: np.ndarray, layer: Layer, over: float) -> Line:
        p, q = np.array(flat(a)), np.array(flat(b))
        way = (q - p) / np.linalg.norm(q - p) * over
        return Line(tuple(p - way), tuple(q + way), layer)

    if one["form"] == "rack":
        if abs(float(start @ look.n)) > 0.01:
            return [], []
        low = at - start * one["module"]
        if abs(float(axis @ look.n)) < 0.01:
            return [along(low, low + far - at, Layer.CENTRE, OVER)], []
        side = np.cross(axis, start) * one["width"] / 2
        return [along(low - side, low + side, Layer.CENTRE, OVER)], []
    ball = one["form"] == "ball"
    # A thread has a thin line at its root, as every thread, and no reference circle.
    middle, layer = (one["root"] / 2, Layer.THIN) if ball else (one["d"] / 2, Layer.CENTRE)
    if abs(float(axis @ look.n)) > 0.999:
        return [Circle(flat(at), middle * scale, layer)], []
    side = np.cross(look.n, axis)
    if np.linalg.norm(side) < 0.999:
        return [], []
    lines: list[Item] = [
        along(at + side * s * middle, far + side * s * middle, layer, 0 if ball else OVER)
        for s in (1, -1)
    ]
    if ball or cut is None or abs(float(at @ look.n) - cut) > 0.02:
        return lines, []
    zones = []
    for s in (1, -1):
        root, tip = (side * s * one[key] / 2 for key in ("root", "tip"))
        lines.append(along(at + root, far + root, Layer.OUTLINE, 0))
        (a, b), (c, d) = flat(at + root), flat(far + tip)
        zones.append((min(a, c), min(b, d), max(a, c), max(b, d)))
    return lines, zones


def outside(line: Line, box: Box) -> list[Line]:
    """What of a line lies outside a box."""
    (x, y), (p, q) = line.a, line.b
    low, high = 0.0, 1.0
    for at, way, least, most in ((x, p - x, box[0], box[2]), (y, q - y, box[1], box[3])):
        if abs(way) < 1e-9:
            if not least < at < most:
                return [line]
            continue
        ends = sorted(((least - at) / way, (most - at) / way))
        low, high = max(low, ends[0]), min(high, ends[1])
    if high - low < 1e-6:
        return [line]

    def point(t: float) -> Point:
        return x + (p - x) * t, y + (q - y) * t

    pieces = ((0.0, low), (high, 1.0))
    return [Line(point(a), point(b), line.layer) for a, b in pieces if b - a > 1e-3]


def pitch(one: Json) -> float:
    return math.pi * one["module"] / math.cos(math.radians(one["helix"]))


def rows(one: Json) -> list[tuple[str, str]]:
    """What the table says of one set of teeth."""
    form, m, count = one["form"], one["module"], one["count"]
    hand = "right" if one["helix"] > 0 else "left"
    lean = f"{degrees(abs(one['helix']))} {hand}" if one["helix"] else "0° (straight)"
    mate = one.get("mate")
    met = [("In mesh with", mate["name"])] if mate else []
    apart = [("Centre distance", number(mate["apart"]))] if mate and mate["apart"] else []
    if form == "ball":
        return [
            ("Ball screw", f"{number(one['d'])} x {number(one['lead'])}"),
            ("Starts and hand", f"{count}, {hand}"),
            ("Ball diameter", number(one["ball"])),
            ("Groove", "to the nut's maker"),
            *met,
        ]
    shape = ("Flanks", "ISO 53, 20°")
    wide = ("Length of the teeth" if form == "worm" else "Face width", number(one["width"]))
    if form == "worm":
        return [
            ("Axial module", number(m)),
            ("Starts", str(count)),
            ("Lead angle and hand", lean),
            ("Lead", number(one["lead"])),
            ("Reference diameter", number(one["d"])),
            wide,
            ("Flanks", "ZA (straight in the axis), 20°"),
            *met,
            *apart,
        ]
    module = [("Module" if not one["helix"] or form == "wheel" else "Normal module", number(m))]
    shift = [("Profile shift x", number(one["shift"]))]
    if form == "rack":
        return [
            *module,
            ("Number of teeth", str(count)),
            ("Helix angle and hand", lean),
            shape,
            ("Pitch along the rack", number(pitch(one))),
            ("Quality", f"ISO 1328-1, class {one['quality']}"),
            *met,
        ]
    if form == "wheel":
        throat = one["d"] + 2 * m * (1 + one["shift"])
        return [
            *module,
            ("Number of teeth", str(count)),
            ("Lead angle and hand", lean),
            ("Reference diameter", number(one["d"])),
            wide,
            ("Throat diameter", number(throat)),
            *shift,
            ("Cut with", "a hob as its worm"),
            ("Quality", f"ISO 1328-1, class {one['quality']}"),
            *met,
            *apart,
        ]
    over = span_of(one)
    return [
        *module,
        ("Number of teeth", str(count)),
        ("Helix angle and hand", lean),
        shape,
        *shift,
        ("Reference diameter", number(one["d"])),
        wide,
        ("Quality", f"ISO 1328-1, class {one['quality']}"),
        *([(f"Span over {over[0]} teeth", f"{over[1]:.3f}")] if over else []),
        *met,
        *apart,
    ]


def degrees(angle: float) -> str:
    """An angle as a shop sets it: 15°, or 6° 22' 06"."""
    seconds = round(angle * 3600)
    if seconds % 3600 == 0:
        return f"{seconds // 3600}°"
    return f"{seconds // 3600}° {seconds // 60 % 60:02d}' {seconds % 60:02d}\""


def draw_teeth(sheet: Sheet, part: Json, right: float, top: float) -> Box | None:
    """The tables of a part's teeth, under each other, with their top right corner at `right`, `top`."""
    sets = [one for one in part.get("features") or [] if one["kind"] == "teeth"]
    if not sets:
        return None
    left, y = right - WIDE, top
    items = sheet.items
    for one in sets:
        head = {"ball": "Ball screw", "rack": "Rack", "worm": "Worm", "wheel": "Worm wheel"}
        items.append(text(head.get(one["form"], "Gear"), left + 2, y - 4.2, 2.9, bold=True))
        foot = y - 6
        for label, words in rows(one):
            items.append(Line((left, foot), (right, foot), Layer.THIN))
            items.append(text(label, left + 2, foot - 2.9, SMALL))
            items.append(text(words, left + LABEL, foot - 2.9, SMALL))
            foot -= ROW
        corners = ((left, y), (right, y), (right, foot), (left, foot))
        for k, corner in enumerate(corners):
            items.append(Line(corner, corners[(k + 1) % 4], Layer.THIN))
        y = foot - 3
    return left, y + 3, right, top
