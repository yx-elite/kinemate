"""Finds a free place for words, dimension lines and leaders round one view.

The board knows all that stands there already. A new thing is tried at many places, the best
liked first, and each place costs something: a little for every mm it is away, a lot for every
line its words would stand on. The cheapest place wins.
"""

from __future__ import annotations

import itertools
import math
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any

import numpy as np

from .sheet import Box, Item, Point, grown, joined, overlap, points_of


class On(StrEnum):
    """What a line on the board is, which says how bad it is to cross it."""

    OUTLINE = "outline"
    HIDDEN = "hidden"
    CENTRE = "centre"
    HATCH = "hatch"
    DIMENSION = "dimension"
    EXTENSION = "extension"
    HOLE = "hole"


KINDS = list(On)
HATCH, EXTENSION = KINDS.index(On.HATCH), KINDS.index(On.EXTENSION)
DIMENSION = KINDS.index(On.DIMENSION)
BAD = 1000.0
"""The cost of something a reader would stumble over: words on words, or words on a line."""
UNDER_WORDS = np.array([BAD, 500, 300, 700, BAD, 600, BAD])
"""What it costs to put words on a line, in the order of `On`."""
ACROSS = {
    On.DIMENSION: np.array([5, 2, 0.4, 0.05, 90, 45, 60]),
    On.EXTENSION: np.array([1.2, 0.4, 0.2, 0.02, 30, 1.5, 1.2]),
}
"""What it costs when a new leader, or a new extension line, goes over a line."""
AIR = 0.9
"""The least room round words, in mm."""

Segment = tuple[float, float, float, float]


@dataclass
class Drawn:
    """Something ready to put on the board: what it looks like, and what it takes."""

    items: list[Item]
    boxes: list[Box] = field(default_factory=list)
    lines: list[tuple[Segment, On]] = field(default_factory=list)
    finish: Callable[[], list[Item]] | None = None
    """Draws the items once the place is chosen: hundreds of places are only looked at."""
    tip: Point | None = None
    """Where a leader points. Another leader through the same spot would share its arrow."""

    def __add__(self, other: Drawn) -> Drawn:
        return Drawn(self.items + other.items, self.boxes + other.boxes, self.lines + other.lines)


def segments_of(items: Iterable[Item], on: On, step: float = 12) -> list[tuple[Segment, On]]:
    found = []
    for item in items:
        points = points_of(item, step)
        found += [((*a, *b), on) for a, b in itertools.pairwise(points)]
    return found


def _through(lines: np.ndarray, box: Box) -> np.ndarray:
    """Which of the lines pass through a box. Most are far off, so they are sorted out first."""
    a, b = lines[:, :2], lines[:, 2:]
    near = (np.minimum(a, b) < box[2:]).all(axis=1) & (np.maximum(a, b) > box[:2]).all(axis=1)
    if near.any():
        near[near] = _cut_through(lines[near], box)
    return near


def _cut_through(lines: np.ndarray, box: Box) -> np.ndarray:
    """Liang and Barsky's way of cutting a line at a box."""
    x, y = lines[:, 0], lines[:, 1]
    dx, dy = lines[:, 2] - x, lines[:, 3] - y
    enter, leave = np.zeros(len(lines)), np.ones(len(lines))
    for way, gap in (
        (-dx, x - box[0]),
        (dx, box[2] - x),
        (-dy, y - box[1]),
        (dy, box[3] - y),
    ):
        flat = np.abs(way) < 1e-12
        with np.errstate(divide="ignore", invalid="ignore"):
            t = np.where(flat, np.where(gap < 0, np.inf, 0), gap / way)
        enter = np.where(flat, np.maximum(enter, t), np.where(way < 0, np.maximum(enter, t), enter))
        leave = np.where(~flat & (way > 0), np.minimum(leave, t), leave)
    return enter < leave


def _boxes_hit(boxes: np.ndarray, line: Segment, air: float) -> int:
    """How many boxes a line goes through, each grown by `air`."""
    if not len(boxes):
        return 0
    near = (boxes[:, 0] - air < max(line[0], line[2])) & (boxes[:, 2] + air > min(line[0], line[2]))
    near &= (boxes[:, 1] - air < max(line[1], line[3])) & (
        boxes[:, 3] + air > min(line[1], line[3])
    )
    row = np.array([line])
    return sum(bool(_through(row, grown(tuple(box), air))[0]) for box in boxes[near])


def _own_hits(one: Drawn) -> int:
    """How often a thing's own lines run through its own words. A line may touch them: a leader
    ends at its frame."""
    boxes = np.array(one.boxes, float).reshape(-1, 4)
    return sum(_boxes_hit(boxes, line, -0.3) for line, _ in one.lines)


def _crossed(lines: np.ndarray, new: Segment) -> np.ndarray:
    """Which of the lines a new one crosses, not counting a mere touch at its ends."""
    a, b = np.array(new[:2]), np.array(new[2:])
    length = math.dist(a, b)
    if length < 0.8:
        return np.zeros(len(lines), bool)
    way = (b - a) / length
    a, b = a + way * 0.3, b - way * 0.3
    p, q = lines[:, :2], lines[:, 2:]
    side_p = way[0] * (p[:, 1] - a[1]) - way[1] * (p[:, 0] - a[0])
    side_q = way[0] * (q[:, 1] - a[1]) - way[1] * (q[:, 0] - a[0])
    r = q - p
    side_a = r[:, 0] * (a[1] - p[:, 1]) - r[:, 1] * (a[0] - p[:, 0])
    side_b = r[:, 0] * (b[1] - p[:, 1]) - r[:, 1] * (b[0] - p[:, 0])
    # A line through the very corner of two others crosses both of them, but one it lies on crosses
    # nothing.
    along = (np.abs(side_p) < 1e-6) & (np.abs(side_q) < 1e-6)
    return (side_p * side_q < 1e-9) & ~along & (side_a * side_b < 0)


def _far(lines: np.ndarray, points: np.ndarray) -> np.ndarray:
    """How far each point is from each line."""
    a, way = lines[:, :2], lines[:, 2:] - lines[:, :2]
    size = np.maximum((way**2).sum(axis=1), 1e-9)
    off = points[:, None, :] - a[None]
    t = np.clip((off * way[None]).sum(axis=2) / size, 0, 1)
    return np.linalg.norm(off - way[None] * t[..., None], axis=2)


def _beside(lines: np.ndarray, new: Segment) -> float:
    """What it costs that a new line runs along another. Two lines close together read as one,
    though they never cross. Nine points are looked at, and two may be close: lines do meet."""
    if not len(lines):
        return 0.0
    at = np.linspace(0.1, 0.9, 9)[:, None]
    points = np.array(new[:2]) * (1 - at) + np.array(new[2:]) * at
    near = _far(lines, points).min(axis=1)
    return 6.0 * max(0, int((near < 2.2).sum()) - 2) + 8.0 * max(0, int((near < 0.9).sum()) - 2)


def _runs_on(lines: np.ndarray, new: Segment) -> bool:
    """True when a level or upright line goes on where another one ends. A shelf under words that
    meets an extension line end to end would seem to belong to it."""
    a, b = np.array(new[:2]), np.array(new[2:])
    k = 0 if abs(b[1] - a[1]) < 1e-6 else 1 if abs(b[0] - a[0]) < 1e-6 else None
    if k is None or not len(lines):
        return False
    level = 1 - k
    along = (np.abs(lines[:, [level, level + 2]] - a[level]) < 1.0).all(axis=1)
    low = np.minimum(lines[:, k], lines[:, k + 2]) - 6
    high = np.maximum(lines[:, k], lines[:, k + 2]) + 6
    return bool((along & (low < max(a[k], b[k])) & (high > min(a[k], b[k]))).any())


class Board:
    def __init__(self) -> None:
        self.drawn: list[Drawn] = []
        self._lines = np.zeros((0, 4))
        self._kinds = np.zeros(0, int)
        self._boxes = np.zeros((0, 4))

    def put(self, drawn: Drawn) -> Drawn:
        if drawn.finish:
            drawn.items, drawn.finish = drawn.finish(), None
        self.drawn.append(drawn)
        self._count()
        return drawn

    def take(self, drawn: Drawn) -> None:
        self.drawn = [one for one in self.drawn if one is not drawn]
        self._count()

    def _count(self) -> None:
        lines = [pair for one in self.drawn for pair in one.lines]
        boxes = [box for one in self.drawn for box in one.boxes]
        self._lines = np.array([line for line, _ in lines], float).reshape(-1, 4)
        self._kinds = np.array([KINDS.index(on) for _, on in lines], int)
        self._boxes = np.array(boxes, float).reshape(-1, 4)

    def extent(self) -> Box:
        """The box round all that stands on the board."""
        low = np.vstack([self._boxes[:, :2], self._lines[:, :2], self._lines[:, 2:]])
        high = np.vstack([self._boxes[:, 2:], self._lines[:, :2], self._lines[:, 2:]])
        (left, foot), (right, top) = low.min(axis=0), high.max(axis=0)
        return float(left), float(foot), float(right), float(top)

    def cost(self, new: Drawn, enough: float = math.inf) -> float:
        """What is in the way of `new`, and where it stands in its own way. Stops counting once it
        is over `enough`."""
        total = BAD * _own_hits(new)
        for box in new.boxes:
            if total > enough:
                return total
            wide = grown(box, AIR)
            if len(self._boxes):
                b = self._boxes
                hit = (b[:, 0] < wide[2]) & (b[:, 2] > wide[0])
                hit &= (b[:, 1] < wide[3]) & (b[:, 3] > wide[1])
                total += BAD * int(hit.sum())
            if len(self._lines):
                hits = self._kinds[_through(self._lines, wide)]
                total += float(UNDER_WORDS[hits].sum())
        for line, on in new.lines:
            if total > enough:
                return total
            total += BAD * _boxes_hit(self._boxes, line, 0.5)
            if len(self._lines):
                total += float(ACROSS[on][self._kinds[_crossed(self._lines, line)]].sum())
        if new.tip and len(self._lines):
            others = self._lines[self._kinds == DIMENSION]
            total += 40 * bool(len(others) and _far(others, np.array([new.tip])).min() < 2.5)
        for line, on in new.lines:
            if total > enough:
                return total
            if on is On.DIMENSION:
                total += _beside(self._lines[self._kinds != HATCH], line)
                total += 30 * _runs_on(self._lines[self._kinds == EXTENSION], line)
        return total

    def best(
        self, tries: Iterable[tuple[float, Callable[[], Drawn]]], enough: float = math.inf
    ) -> tuple[float, Drawn] | None:
        """The cheapest of the places. Each comes with what it costs by itself."""
        found: tuple[float, Drawn] | None = None
        for price, make in sorted(tries, key=lambda one: one[0]):
            limit = found[0] if found else enough
            if price >= limit:
                break
            drawn = make()
            total = price + self.cost(drawn, limit - price)
            if total < limit:
                found = total, drawn
        return found


def crossings(drawn: Sequence[Drawn]) -> list[dict[str, Any]]:
    """Words that stand on words, or on any line: what a good sheet has none of. A thing's own lines
    count too, because a leader can run back through its own frame."""
    found: list[dict[str, Any]] = []
    boxes = [(k, box) for k, one in enumerate(drawn) for box in one.boxes]
    lines = np.array([line for one in drawn for line, _ in one.lines], float).reshape(-1, 4)
    kinds = [on for one in drawn for _, on in one.lines]
    for i, (k, box) in enumerate(boxes):
        for m, other in boxes[i + 1 :]:
            if m != k and overlap(grown(box, -0.05), grown(other, -0.05)):
                found.append({"what": "words on words", "at": box, "other": other})
        if len(lines):
            for j in np.nonzero(_through(lines, grown(box, -0.3)))[0]:
                line = tuple(map(float, lines[j]))
                found.append({"what": f"words on {kinds[j]}", "at": box, "other": line})
    return found


def box_about(drawn: Drawn) -> Box:
    boxes = [*drawn.boxes]
    for (x0, y0, x1, y1), _ in drawn.lines:
        boxes.append((min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)))
    return joined(boxes)


def moved(drawn: Drawn, dx: float, dy: float, move: Callable[..., list[Item]]) -> Drawn:
    return Drawn(
        move(drawn.items, dx, dy),
        [(a + dx, b + dy, c + dx, d + dy) for a, b, c, d in drawn.boxes],
        [((a + dx, b + dy, c + dx, d + dy), on) for (a, b, c, d), on in drawn.lines],
    )
