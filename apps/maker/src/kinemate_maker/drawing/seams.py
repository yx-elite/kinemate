"""What a welded part has on its drawing beside the rest: the weld signs of ISO 2553, system A, its cut list, and the notes that
hold for all of its welds."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np

from .. import welds
from .board import Drawn
from .callouts import Target, place_tag
from .sheet import CAP, Arc, Box, Circle, Item, Layer, Line, Point, Sheet
from .signs import rows
from .sketch import Sketch, angle_to
from .solid import Flat, Vec
from .words import SIZE, SMALL, number, text, text_width, words_box, write

Json = dict[str, Any]

HIGH = 1.15 * CAP * SIZE
"""How high a weld sign is."""
RING = 1.3
"""The ring where a leader meets its shelf: welded all round."""
GAP = 1.3
"""From the whole line of a sign to its dashed one, which stands for the far side."""


@dataclass
class WeldTag:
    """A weld sign on its shelf. It stands on the whole line, since the arrow points at the seam itself."""

    weld: welds.Weld
    count: int = 1
    back: float = 60.0
    _boxes: list[Box] | None = field(default=None, repr=False)

    @property
    def size(self) -> str:
        return ("a" if self.weld.kind == "fillet" else "s") + number(self.weld.size)

    @property
    def long(self) -> str:
        if not self.weld.beads:
            return ""
        n, length, gap = self.weld.beads
        return f"{n} x {number(length)} ({number(gap)})"

    @property
    def tail(self) -> str:
        return f"{self.count}x" if self.count > 1 else ""

    @property
    def rows(self) -> list[list[str]]:
        """What the report says when it finds no place."""
        return [[f"weld {self.size}"]]

    @property
    def first_width(self) -> float:
        wide = 2.2 + text_width(self.size, SIZE) + 0.8 + HIGH + 1.2
        if self.long:
            wide += text_width(self.long, SIZE) + 1
        return wide

    @property
    def width(self) -> float:
        return self.first_width + (2.6 + text_width(self.tail, SIZE) if self.tail else 0)

    def room(self, x: float, shelf: float) -> list[Box]:
        if self._boxes is None:
            self._boxes = self.drawn(0, 0).boxes
        return [(a + x, b + shelf, c + x, d + shelf) for a, b, c, d in self._boxes]

    def at_elbow(self, elbow: Point) -> list[Item]:
        return [Circle(elbow, RING, Layer.SYMBOL)] if self.weld.round else []

    def drawn(self, x: float, shelf: float) -> Drawn:
        y = shelf + 0.55
        left = x + 2.2
        items = write([self.size], left, y)
        sign = left + text_width(self.size, SIZE) + 0.8
        items += sign_of(self.weld.kind, sign, shelf, 1)
        right = sign + HIGH
        foot = shelf - 0.4
        if self.weld.both:
            items += sign_of(self.weld.kind, sign, shelf, -1)
            items += write([self.size], left, shelf - 0.55 - CAP * SIZE)
            foot = shelf - HIGH - 0.4
        else:
            items.append(Line((x, shelf - GAP), (x + self.first_width, shelf - GAP), Layer.HIDDEN))
            foot = shelf - GAP - 0.3
        if self.long:
            items += write([self.long], right + 1, y)
            if self.weld.both:
                items += write([self.long], right + 1, shelf - 0.55 - CAP * SIZE)
        boxes = [(left, foot, x + self.first_width, shelf + HIGH + 0.2)]
        if self.tail:
            end = x + self.first_width
            items += rows([(end + 1.6, shelf + 1.6), (end, shelf), (end + 1.6, shelf - 1.6)])
            items += write([self.tail], end + 2.2, shelf - CAP * SIZE / 2)
            boxes.append(words_box([self.tail], end + 2.2, shelf - CAP * SIZE / 2))
        return Drawn(items, boxes)


def sign_of(kind: str, x: float, y: float, way: int) -> list[Item]:
    """The sign of one weld on a line at `y`, over it with `way` 1 and under it with -1. Its upright stroke is always at the left."""
    top, right = y + way * HIGH, x + HIGH
    if kind == "fillet":
        return rows([(x, y), (x, top), (right, y)])
    if kind == "flare":
        # A quarter round, for a tube's corner that rolls off its plate.
        start, end = (180, 270) if way > 0 else (90, 180)
        return [*rows([(x, y), (x, top)]), Arc((right + 0.6, top), HIGH, start, end, Layer.SYMBOL)]
    return rows([(x, y), (x, top)]) + rows([(x, y), (right, top)])


def _targets(sketch: Sketch, weld: welds.Weld, body: welds._Body) -> tuple[list[Target], int]:
    """Where a leader may point at a weld in one view, and how well it is seen there: 2 for its corner from the end, 1 for a line."""
    look = sketch.look
    if sketch.view.cut is not None:
        return [], 0
    most = max(edge.length for edge in weld.edges)
    points: list[Target] = []
    lines: list[Target] = []
    for edge in weld.edges:
        if edge.length < 0.3 * most:
            continue
        one = edge.beside[1]
        air = welds.air_of(edge)
        along = abs(float(one.along @ look.n))
        if along > 0.99:
            near = max((edge.points[0], edge.points[-1]), key=lambda p: float(p @ look.n))
            if not body.free(near + air * 0.6 + look.n * 0.3, look.n):
                continue
            ways = one.outs if edge.kind in ("flush", "corner") else one.ways
            turns = [
                angle_to((0, 0), (float(way @ look.u), float(way @ look.v))) for way in (air, *ways)
            ]
            half = max(40.0, *(abs((turn - turns[0] + 180) % 360 - 180) for turn in turns[1:]))
            points.append(Target(sketch.at(near), 0, turns[0] - half, turns[0] + half))
        elif along < 0.01 and body.free(edge.points[4] + air * 0.6, look.n):
            out = float(air @ look.u), float(air @ look.v)
            size = float(np.hypot(*out))
            if size < 0.3:
                continue
            a, b = sketch.at(edge.points[0]), sketch.at(edge.points[-1])
            lines.append(Target((0, 0), line=(a, b), out=(out[0] / size, out[1] / size)))
    return (points, 2) if points else (lines, 1 if lines else 0)


def call_welds(part: Json, found: welds.Welded, sketches: dict[str, Sketch]) -> list[str]:
    """Puts a sign at every weld, once for those that are alike. Gives back the ones that found no place."""
    if not found.welds or found.body is None:
        return []
    pieces = part["weldment"]["pieces"]
    alike: dict[tuple[Any, ...], list[welds.Weld]] = {}
    for weld in found.welds:
        marks = tuple(pieces[k]["mark"] for k in weld.of)
        key = marks, weld.kind, weld.size, weld.round, weld.both, weld.beads, round(weld.length)
        alike.setdefault(key, []).append(weld)
    load = dict.fromkeys(sketches, 0)
    missed = []
    for group in sorted(alike.values(), key=lambda row: -row[0].length):
        seen = []
        for place, sketch in sketches.items():
            for weld in group:
                targets, good = _targets(sketch, weld, found.body)
                if good:
                    seen.append((-good, load[place], place, targets, weld))
        seen.sort(key=lambda one: one[:3])
        for _, _, place, targets, weld in seen:
            if place_tag(sketches[place], targets, WeldTag(weld, len(group))):
                load[place] += 1
                break
            sketches[place].missed.pop()
        else:
            names = " to ".join(pieces[k]["name"] for k in group[0].of)
            missed.append(f"weld {WeldTag(group[0]).size}, {names}")
    return missed


def weld_notes(part: Json, found: welds.Welded) -> list[str]:
    """What holds for all welds of a part, so it stands on the sheet once."""
    if not found.welds:
        return []
    notes = [
        "Welds: signs as in ISO 2553, system A. Quality ISO 5817-C",
        "Sizes between faces that are not milled: ISO 13920-BF",
    ]
    if part["weldment"]["milled"]:
        notes.append("Faces with an Ra are milled after welding: (+) in the cut list is for that")
    return notes


def tube_rounds(part: Json) -> set[float]:
    """The radii a tube comes with: nobody makes them, so nobody needs to read them."""
    tubes = [block["tube"] for block in part.get("blocks") or [] if block.get("tube")]
    return {value for one in tubes for value in (one["r"], one["ri"])}


def out_of_sight(part: Json, flat: Flat) -> bool:
    """Is a flat face the inner side of a tube? Its size is in the cut list, and nobody measures in there."""
    for block in part.get("blocks") or []:
        tube = block.get("tube")
        if not tube or block["shape"] != "box":
            continue
        for k in range(3):
            if tube["axis"][k] or abs(flat.out[k]) < 0.999:
                continue
            wall = block["from"][k] + tube["t"] if flat.out[k] > 0 else block["to"][k] - tube["t"]
            inside = all(
                low - 0.05 < value < high + 0.05
                for low, value, high in zip(block["from"], flat.middle, block["to"], strict=True)
            )
            if inside and abs(flat.middle[k] - wall) < 0.05:
                return True
    return False


def piece_at(part: Json, at: Vec, out: Vec) -> tuple[list[float], list[float]] | None:
    """The two corners of the piece a face of a welded part belongs to: a mark stands on that piece, not on one in line with it."""
    if not part.get("weldment"):
        return None
    under = at - out * 0.05
    for block in part["blocks"]:
        if block["shape"] == "box" and all(
            low < value < high
            for low, value, high in zip(block["from"], under, block["to"], strict=True)
        ):
            return block["from"], block["to"]
    return None


COLUMNS = (("No.", 8), ("Piece", 27), ("Size", 43), ("Length", 14), ("Qty", 8), ("Material", 18), ("kg", 10))  # fmt: skip
ROW = 4.3


def _called(names: list[str]) -> str:
    """One name for pieces that are cut alike: what their names begin with."""
    first = names[0].split()
    same = next((n for n in range(len(first), 0, -1) if all(one.split()[:n] == first[:n] for one in names)), 0)  # fmt: skip
    return " ".join(first[:same]) or names[0]


def draw_cut_list(sheet: Sheet, part: Json, right: float, top: float) -> Box | None:
    """The table of the pieces a welded part is put together from, with its top right corner at `right`, `top`."""
    weldment = part.get("weldment")
    if not weldment:
        return None
    wide = sum(size for _, size in COLUMNS)
    left, items = right - wide, sheet.items
    alike: dict[int, list[Json]] = {}
    for piece in weldment["pieces"]:
        alike.setdefault(piece["mark"], []).append(piece)
    lines = [[label for label, _ in COLUMNS]]
    for mark, row in alike.items():
        one = row[0]
        lines.append(
            [
                str(mark),
                _called([piece["name"] for piece in row]),
                one["size"],
                "" if one["length"] is None else number(round(one["length"], 1)),
                str(len(row)),
                one["material"] or "\u2013",
                "\u2013" if one["kg"] is None else f"{sum(piece['kg'] for piece in row):.2f}",
            ]
        )
    items.append(text("Cut list", left + 2, top - 4.2, 2.9, bold=True))
    y = top - 6
    for n, cells in enumerate(lines):
        items.append(Line((left, y), (right, y), Layer.THIN))
        x = left
        for words, (_, size) in zip(cells, COLUMNS, strict=True):
            fit = min(SMALL, SMALL * (size - 2.4) / max(text_width(words, SMALL), 0.1))
            items.append(text(words, x + 1.6, y - 3.1, fit, bold=n == 0))
            x += size
        y -= ROW
    for a, b in (((left, top), (right, top)), ((right, top), (right, y)), ((right, y), (left, y)), ((left, y), (left, top))):  # fmt: skip
        items.append(Line(a, b, Layer.THIN))
    return left, y, right, top
