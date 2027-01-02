"""The neutral sheet: what stands on a drawing, before it becomes a PDF, a DXF or an SVG.

Everything is in mm on the paper, x to the right and y up. Each thing has a layer, and the layer
alone says how thick and how dashed it is, so the three files always look the same.
"""

from __future__ import annotations

import itertools
import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field, replace
from enum import StrEnum

Point = tuple[float, float]
Box = tuple[float, float, float, float]
"""Left, bottom, right, top."""


class Layer(StrEnum):
    OUTLINE = "outline"
    THIN = "thin"
    HIDDEN = "hidden"
    CENTRE = "centre"
    DIMENSION = "dimension"
    HATCH = "hatch"
    TEXT = "text"
    SYMBOL = "symbol"
    FRAME = "frame"


THICK = {Layer.OUTLINE, Layer.FRAME}
DASHES: dict[Layer, tuple[float, ...]] = {
    Layer.HIDDEN: (2.6, 1.1),
    Layer.CENTRE: (7.0, 1.2, 0.6, 1.2),
}
SHORT_CENTRE = 11.0
"""A centre line shorter than this has no room for its dashes, so it is drawn whole (ISO 128)."""


@dataclass(frozen=True)
class Line:
    a: Point
    b: Point
    layer: Layer


@dataclass(frozen=True)
class Circle:
    middle: Point
    r: float
    layer: Layer


@dataclass(frozen=True)
class Arc:
    """A piece of a circle, from `start` to `end` in degrees, always the other way from a clock."""

    middle: Point
    r: float
    start: float
    end: float
    layer: Layer


@dataclass(frozen=True)
class Path:
    """A true curve as a fine row of points, or a closed box."""

    points: tuple[Point, ...]
    layer: Layer
    closed: bool = False


@dataclass(frozen=True)
class Fill:
    """A filled shape: an arrow or the triangle of a datum."""

    points: tuple[Point, ...]
    layer: Layer = Layer.DIMENSION


@dataclass(frozen=True)
class Text:
    """Words with their left end at `at`. `size` is the font size; `width` how wide they are."""

    at: Point
    words: str
    size: float
    width: float
    turn: float = 0
    bold: bool = False
    grey: bool = False
    layer: Layer = Layer.TEXT


Item = Line | Circle | Arc | Path | Fill | Text


@dataclass
class Sheet:
    name: str
    width: float
    height: float
    title: str = ""
    thick: float = 0.5
    thin: float = 0.25
    items: list[Item] = field(default_factory=list)

    def line_width(self, layer: Layer) -> float:
        return self.thick if layer in THICK else self.thin


def length_of(item: Item) -> float:
    match item:
        case Line(a, b):
            return math.dist(a, b)
        case Circle(_, r):
            return 2 * math.pi * r
        case Arc(_, r, start, end):
            return math.radians(end - start) * r
        case Path(points, _, closed):
            row = (*points, points[0]) if closed else points
            return sum(math.dist(a, b) for a, b in itertools.pairwise(row))
    return 0


def dashes_of(item: Item) -> tuple[tuple[float, ...], float] | None:
    """The dash pattern of a line and where in it the line starts, or None for a whole line.

    A centre line starts so that a long dash lies over its middle: the two centre lines of a hole
    then always cross in a dash, never in a gap.
    """
    layer = item.layer
    pattern = DASHES.get(layer)
    length = length_of(item)
    if pattern is None or (layer is Layer.CENTRE and length < SHORT_CENTRE):
        return None
    if layer is Layer.HIDDEN:
        return pattern, 0.0
    return pattern, (pattern[0] / 2 - length / 2) % sum(pattern)


def round_point(middle: Point, r: float, degrees: float) -> Point:
    angle = math.radians(degrees)
    return middle[0] + r * math.cos(angle), middle[1] + r * math.sin(angle)


def points_of(item: Item, step: float = 8) -> list[Point]:
    """The corners of an item, round ones every `step` degrees: for boxes and for finding hits."""
    match item:
        case Line(a, b):
            return [a, b]
        case Circle(middle, r):
            n = max(8, round(360 / step))
            return [round_point(middle, r, 360 * k / n) for k in range(n + 1)]
        case Arc(middle, r, start, end):
            n = max(2, math.ceil((end - start) / step))
            return [round_point(middle, r, start + (end - start) * k / n) for k in range(n + 1)]
        case Path(points, _, closed):
            return [*points, points[0]] if closed else list(points)
        case Fill(points):
            return [*points, points[0]]
        case Text():
            left, low, right, high = text_box(item)
            return [(left, low), (right, low), (right, high), (left, high), (left, low)]


CAP = 0.718
"""How tall a capital letter of Helvetica is, as a part of its font size."""


def text_box(text: Text) -> Box:
    """The box round the letters themselves, so a line 1 mm under a number does not touch it."""
    low = -0.2 * text.size if set(text.words) & set("gjpqy(),;[]") else 0.0
    high = CAP * text.size
    x, y = text.at
    if abs(text.turn - 90) < 1:
        return x - high, y, x - low, y + text.width
    return x, y + low, x + text.width, y + high


def box_of(items: Iterable[Item]) -> Box:
    points = [point for item in items for point in points_of(item)]
    return box_round(points)


def box_round(points: Sequence[Point]) -> Box:
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return min(xs), min(ys), max(xs), max(ys)


def grown(box: Box, by: float) -> Box:
    return box[0] - by, box[1] - by, box[2] + by, box[3] + by


def joined(boxes: Iterable[Box]) -> Box:
    lefts, lows, rights, tops = zip(*boxes, strict=True)
    return min(lefts), min(lows), max(rights), max(tops)


def overlap(a: Box, b: Box) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def placed(items: Iterable[Item], dx: float, dy: float, scale: float = 1) -> list[Item]:
    """The items made `scale` times as big about the origin, then moved. Words keep their size."""

    def at(point: Point) -> Point:
        return point[0] * scale + dx, point[1] * scale + dy

    moved: list[Item] = []
    for item in items:
        match item:
            case Line(a, b):
                moved.append(replace(item, a=at(a), b=at(b)))
            case Circle(middle, r) | Arc(middle, r):
                moved.append(replace(item, middle=at(middle), r=r * scale))
            case Path(points) | Fill(points):
                moved.append(replace(item, points=tuple(map(at, points))))
            case Text():
                moved.append(replace(item, at=at(item.at)))
    return moved


def turned(items: Iterable[Item]) -> list[Item]:
    """The items turned a quarter about the origin, so they read from the right of the sheet."""

    def at(point: Point) -> Point:
        return -point[1], point[0]

    done: list[Item] = []
    for item in items:
        match item:
            case Line(a, b):
                done.append(replace(item, a=at(a), b=at(b)))
            case Circle(middle):
                done.append(replace(item, middle=at(middle)))
            case Arc(middle, _, start, end):
                done.append(replace(item, middle=at(middle), start=start + 90, end=end + 90))
            case Path(points) | Fill(points):
                done.append(replace(item, points=tuple(map(at, points))))
            case Text():
                done.append(replace(item, at=at(item.at), turn=item.turn + 90))
    return done
