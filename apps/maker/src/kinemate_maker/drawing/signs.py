"""The signs of a drawing as strokes: arrows, tolerance frames, datum letters, roughness marks and
the sign of first-angle projection."""

from __future__ import annotations

import itertools
import math
from collections.abc import Sequence

from .board import Drawn
from .sheet import CAP, Circle, Fill, Item, Layer, Line, Point
from .words import SIZE, Sign, Words, number, text, text_width, words_width, write

ARROW = 3.0
FRAME = 6.0
"""How high a tolerance frame is: twice and a bit the height of its letters."""


def arrow(tip: Point, back: Point, length: float = ARROW) -> Fill:
    """A slim filled arrow with its point at `tip`, coming from `back`."""
    size = math.dist(tip, back) or 1
    x, y = (back[0] - tip[0]) / size, (back[1] - tip[1]) / size
    wide = length * math.tan(math.radians(9))
    foot = tip[0] + x * length, tip[1] + y * length
    return Fill((tip, (foot[0] - y * wide, foot[1] + x * wide),
                 (foot[0] + y * wide, foot[1] - x * wide)))  # fmt: skip


def rows(points: Sequence[Point], layer: Layer = Layer.SYMBOL) -> list[Item]:
    return [Line(a, b, layer) for a, b in itertools.pairwise(points)]


def control_sign(kind: str, x: float, y: float) -> list[Item]:
    """An ISO 1101 sign in a square cell with its lower left corner at x, y."""

    def at(dx: float, dy: float) -> Point:
        return x + dx * FRAME, y + dy * FRAME

    if kind == "position":
        return [
            Circle(at(0.5, 0.5), 0.2 * FRAME, Layer.SYMBOL),
            *rows([at(0.16, 0.5), at(0.84, 0.5)]),
            *rows([at(0.5, 0.16), at(0.5, 0.84)]),
        ]
    if kind == "flatness":
        corners = [at(0.13, 0.3), at(0.63, 0.3), at(0.87, 0.7), at(0.37, 0.7), at(0.13, 0.3)]
        return rows(corners)
    if kind == "perpendicularity":
        return rows([at(0.2, 0.24), at(0.8, 0.24)]) + rows([at(0.5, 0.24), at(0.5, 0.8)])
    return rows([at(0.22, 0.2), at(0.52, 0.8)]) + rows([at(0.48, 0.2), at(0.78, 0.8)])


def control_width(control: dict, round_zone: bool) -> float:
    words: Words = [*([Sign.DIAMETER] if round_zone else []), number(control["tol"])]
    return FRAME + words_width(words) + 2.4 + len(control["to"]) * FRAME


def control_frame(control: dict, x: float, y: float, round_zone: bool) -> Drawn:
    """A tolerance frame with its lower left corner at x, y."""
    words: Words = [*([Sign.DIAMETER] if round_zone else []), number(control["tol"])]
    foot = y + (FRAME - CAP * SIZE) / 2
    cells = [FRAME, words_width(words) + 2.4, *[FRAME] * len(control["to"])]
    whole = sum(cells)
    items: list[Item] = control_sign(control["kind"], x, y)
    items += write(words, x + FRAME + 1.2, foot)
    left = x
    for k, cell in enumerate(cells):
        if k > 1:
            items += write([control["to"][k - 2]], left + cell / 2, foot, anchor="middle")
        left += cell
        if k < len(cells) - 1:
            items += rows([(left, y), (left, y + FRAME)])
    items += rows([(x, y), (x + whole, y), (x + whole, y + FRAME), (x, y + FRAME), (x, y)])
    return Drawn(items, [(x, y, x + whole, y + FRAME)])


def datum(letter: str, foot: Point, out: Point, stem: float) -> Drawn:
    """A datum letter in its box, on a filled triangle that stands on a line at `foot`."""
    ax, ay = -out[1], out[0]

    def at(along: float, away: float) -> Point:
        return foot[0] + ax * along + out[0] * away, foot[1] + ay * along + out[1] * away

    half = 2.6
    triangle = Fill((at(0, 2.6), at(1.6, 0), at(-1.6, 0)), Layer.SYMBOL)
    middle = at(0, 2.6 + stem + half)
    box = middle[0] - half, middle[1] - half, middle[0] + half, middle[1] + half
    edge = [(box[0], box[1]), (box[2], box[1]), (box[2], box[3]), (box[0], box[3])]
    items: list[Item] = [triangle, *rows([at(0, 2.6), at(0, 2.6 + stem)])]
    items += rows([*edge, edge[0]])
    items += write([letter], middle[0], middle[1] - CAP * SIZE / 2, anchor="middle")
    a, b = at(-1.6, 1), at(1.6, 2.6 + stem)
    low = min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1])
    return Drawn(items, [box, low])


def roughness_width(um: float, size: float = SIZE) -> float:
    return 1.9 * size * CAP / 2.5 * 2.5 + text_width(f"Ra {number(um)}", size) + 1


def roughness(um: float | None, x: float, y: float, size: float = SIZE) -> Drawn:
    """An ISO 21920 mark for a face that is cut, with its tip at x, y. Without a number it is the
    bare hook that stands for "the other marks on this sheet"."""
    h = 1.4 * CAP * size
    slope = math.tan(math.radians(60))
    left, right = (x - h / slope, y + h), (x + h / slope, y + h)
    if um is None:
        top = x + 2 * h / slope, y + 2 * h
        return Drawn([*rows([left, (x, y), top])], [(left[0], y, top[0], top[1])])
    high = 2.1 * h
    top = x + high / slope, y + high
    words = f"Ra {number(um)}"
    end = top[0] + text_width(words, size) + 1.2
    items: list[Item] = [*rows([left, (x, y), top, (end, top[1])]), *rows([left, right])]
    items.append(text(words, top[0] + 0.5, top[1] - CAP * size - 0.8, size))
    return Drawn(items, [(left[0], y + 1, top[0], top[1]), (x + 0.5, y + h, end, top[1])])


def first_angle(x: float, y: float, h: float) -> list[Item]:
    """The sign of first-angle projection, `h` high with its middle at x, y: the cone's side view
    at the left and its round view at the right."""
    big, small = h / 2, h / 4
    left, long = x - 1.15 * h, 1.0 * h
    ring = x + 0.65 * h
    return [
        *rows(
            [(left, y - small), (left + long, y - big), (left + long, y + big), (left, y + small),
             (left, y - small)], Layer.OUTLINE),
        Circle((ring, y), big, Layer.OUTLINE),
        Circle((ring, y), small, Layer.OUTLINE),
        Line((left - 0.15 * h, y), (left + long + 0.15 * h, y), Layer.CENTRE),
        Line((ring - 0.65 * h, y), (ring + 0.65 * h, y), Layer.CENTRE),
        Line((ring, y - 0.65 * h), (ring, y + 0.65 * h), Layer.CENTRE),
    ]  # fmt: skip
