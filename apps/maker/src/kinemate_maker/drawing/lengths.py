"""The straight dimensions: which lengths a workshop needs, and where their lines go.

A length is said once, in the view that shows both its ends. Holes are measured from the datum's
edge, or as one length about the middle when they stand evenly to both sides of it: that is how
they work in the machine, and how a workshop sets its zero.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import dataclass, field

import numpy as np

from .board import Drawn, On
from .features import Features, Holes, Marks, Snap, is_hole_floor
from .sheet import Item, Layer, Line, turned
from .signs import ARROW, arrow
from .sketch import Sketch
from .solid import Flat, Solid, Vec
from .words import SIZE, Limits, Sign, Words, limits, number, words_box, words_width, write

FIRST = 9.0
"""How far the first dimension line stands from the part, in mm, and how far the next from it."""
NEXT = 7.5
GAP = 0.8
LIFT = 0.9
"""The air between a dimension line and its number."""


@dataclass
class Length:
    """A length to write in a view, in mm on the paper. `way` 0 is level, 1 is upright."""

    way: int
    low: float
    high: float
    words: Words
    low_at: tuple[float, ...]
    """Where the extension lines may start, on the other axis."""
    high_at: tuple[float, ...]
    within: tuple[float, float] | None = None
    """Where the line may stand on the part itself, for the diameter of a step."""
    whole: bool = False


@dataclass
class Asked:
    """A length between two levels of the part, before a view is chosen for it."""

    axis: Vec
    low: float
    high: float
    words: Words
    place: str | None = None
    low_spots: list[Vec] = field(default_factory=list)
    high_spots: list[Vec] = field(default_factory=list)
    clear: float = 0
    """How far extension lines stay off the spots: a hole's own size."""
    whole: bool = False


def linear(
    low: float, high: float, starts: tuple[float, float], at: float, words: Words, side: float
) -> Drawn:
    """A level dimension at height `at`. `side` moves its words: 0 in the middle, beyond 1 or -1
    outside an arrow."""
    items: list[Item] = []
    lines = []
    for x, start in zip((low, high), starts, strict=True):
        if abs(at - start) < 0.01:
            continue
        up = 1 if at > start else -1
        a, b = (x, start + GAP * up), (x, at + 1.5 * up)
        items.append(Line(a, b, Layer.DIMENSION))
        lines.append(((*a, *b), On.EXTENSION))
    wide = words_width(words)
    span = high - low
    small = any(isinstance(run, Limits) for run in words)
    foot = at + LIFT + (0.28 * SIZE if small else 0)
    tight = span < 2 * ARROW + 1.5
    left, right = (low - 5, high + 5) if tight else (low, high)
    if abs(side) <= 1:
        x = (low + high) / 2 + side * (span - wide) / 2
    elif side > 0:
        x = high + (5.6 if tight else 1.5) + wide / 2
        right = x + wide / 2
    else:
        x = low - (5.6 if tight else 1.5) - wide / 2
        left = x - wide / 2
    for tip, way in ((low, 1), (high, -1)):
        items.append(arrow((tip, at), (tip - way if tight else tip + way, at)))
    items.append(Line((left, at), (right, at), Layer.DIMENSION))
    lines.append(((left, at, right, at), On.DIMENSION))
    items += write(words, x, foot, anchor="middle")
    return Drawn(items, [words_box(words, x, foot, anchor="middle")], lines)


def upright(drawn: Drawn) -> Drawn:
    """A level dimension turned so that it measures upwards and reads from the right."""
    return Drawn(
        turned(drawn.items),
        [(-d, a, -b, c) for a, b, c, d in drawn.boxes],
        [((-b, a, -d, c), on) for (a, b, c, d), on in drawn.lines],
    )


class Lanes:
    """The dimension lines beside one view: shorter ones inside, one step apart, and lengths that
    follow each other on one line."""

    def __init__(self, sketch: Sketch) -> None:
        self.sketch = sketch
        self.taken: list[tuple[int, int, float, float, float]] = []

    def _price(self, way: int, side: int, off: float, low: float, high: float) -> float:
        price = off * 0.9
        for other_way, other_side, other, a, b in self.taken:
            if (other_way, other_side) != (way, side):
                continue
            apart = abs(off - other)
            if low < b - 0.1 and a + 0.1 < high:
                if apart < NEXT - 0.01:
                    return float("inf")
            elif apart < 0.01:
                price -= 3
            elif apart < NEXT:
                price += 4
        return price

    def _between(self, way: int, end: int, off: float, length: Length, side: float) -> float:
        """Words outside their arrows, in a gap before the next length on the same line, read as the size of that gap."""
        if abs(side) <= 1:
            return 0.0
        for other_way, other_end, other, a, b in self.taken:
            if (other_way, other_end) != (way, end) or abs(off - other) > 0.01:
                continue
            gap = a - length.high if side > 0 else length.low - b
            if -0.1 < gap < 30:
                return 4.0
        return 0.0

    def _tries(self, length: Length) -> Iterable[tuple[float, Callable[[], Drawn], tuple]]:
        sketch, way = self.sketch, length.way
        across = 1 - way
        wide = words_width(length.words)
        span = length.high - length.low
        fits = span > wide + 1.6
        sides = [(0.0, 0.0)] if fits else [(1.2, 1.0), (-1.2, 1.4)]
        if fits and span > wide + 12:
            sides += [(0.55, 2.0), (-0.55, 2.0)]
        for end in (-1, 1):
            edge = sketch.low[across] if end < 0 else sketch.high[across]
            pick = min if end < 0 else max
            starts = pick(length.low_at), pick(length.high_at)
            deep = sum(abs(edge - start) for start in starts)
            liked = 0 if end < 0 else 2.5
            for off in np.arange(FIRST, 84, NEXT / 5):
                at = edge + end * float(off)
                for side, more in sides:
                    beyond = wide + 7 if abs(side) > 1 else 0
                    a = length.low - (beyond if side < -1 else 0)
                    b = length.high + (beyond if side > 1 else 0)
                    price = self._price(way, end, float(off), a, b)
                    if price == float("inf"):
                        continue
                    price += liked + more + deep * 0.12
                    price += self._between(way, end, float(off), length, side)
                    yield price, self._maker(length, starts, at, side), (way, end, off, a, b)
        if length.within and fits:
            a, b = length.within
            count = max(1, int((b - a) / 3))
            for k in range(count):
                x = a + (b - a) * (k + 0.5) / count
                if min(x - a, b - x) < 2:
                    continue
                for side in (0, 0.6, -0.6):
                    price = 13 + abs(x - (a + b) / 2) * 0.05
                    yield price, self._maker(length, (x, x), x, side), ()

    def _maker(
        self, length: Length, starts: tuple[float, float], at: float, side: float
    ) -> Callable[[], Drawn]:
        def make() -> Drawn:
            if length.way == 0:
                return linear(length.low, length.high, starts, at, length.words, side)
            level = (-starts[0], -starts[1])
            return upright(linear(length.low, length.high, level, -at, length.words, side))

        return make

    def place(self, length: Length) -> None:
        tries = list(self._tries(length))
        lanes = {id(make): lane for _, make, lane in tries}
        kept: dict[int, tuple] = {}

        def watched(make: Callable[[], Drawn]) -> Callable[[], Drawn]:
            def run() -> Drawn:
                drawn = make()
                kept[id(drawn)] = lanes[id(make)]
                alive.append(drawn)
                return drawn

            return run

        alive: list[Drawn] = []
        found = self.sketch.board.best([(price, watched(make)) for price, make, _ in tries])
        if found is None:
            self.sketch.missed.append("".join(w for w in length.words if isinstance(w, str)))
            return
        self.sketch.board.put(found[1])
        lane = kept[id(found[1])]
        if lane:
            self.taken.append(lane)


def size_words(d: float, marks: Marks, count: int = 1) -> list:
    """A diameter with its fit: "2x ø21 H7" and the two deviations behind it."""
    words: list = [f"{count}x "] if count > 1 else []
    words += [Sign.DIAMETER, number(d)]
    if marks.fit:
        words += [f" {marks.fit['zone']}", limits(marks.fit["upper"], marks.fit["lower"])]
    return words


class Planner:
    """Works out which lengths the part needs. It thinks in mm of the part, not of the paper."""

    def __init__(self, solid: Solid, features: Features, snap: Snap, sketches: dict[str, Sketch]):
        self.solid, self.features, self.snap = solid, features, snap
        self.sketches = sketches
        self.asked: list[Asked] = []
        self.axes: dict[str, set[int]] = {place: set() for place in sketches}
        self._known: set[tuple] = set()
        front = sketches["front"].look
        self.ways = [front.u, front.v, front.n]

    def ends(self, axis: Vec) -> tuple[float, float]:
        """The lowest and highest level of the part along an axis."""
        one, two = float(self.solid.low @ axis), float(self.solid.high @ axis)
        return self.snap(min(one, two)), self.snap(max(one, two))

    def ask(self, axis: Vec, low: float, high: float, words: Words | None = None, **more) -> None:
        low, high = min(low, high), max(low, high)
        key = (*np.round(axis, 2), round(low, 2), round(high, 2))
        if high - low < 0.05 or key in self._known:
            return
        self._known.add(key)
        words = words or [number(round(high - low, 3))]
        self.asked.append(Asked(axis, low, high, words, **more))

    def zero(self, axis: Vec) -> float | None:
        """The level of the datum face that is square to an axis."""
        for face in self.features.faces:
            if face.marks.datum and abs(float(face.out @ axis)) > 0.999:
                return self.snap(float(face.at @ axis))
        return None

    def plan(self) -> None:
        for place, sketch in self.sketches.items():
            for hole in self.features.holes:
                if sketch.faces_us(hole):
                    self._place_holes(place, sketch, hole)
        if self.features.axis is not None:
            axis = self.ways[0]
            self._ladder(axis, self._step_levels(axis))
            self.ask(axis, *self.ends(axis), whole=True)
            return
        for axis in self.ways:
            self._ladder(axis, self._face_levels(axis))
            self.ask(axis, *self.ends(axis), whole=True)

    def _place_holes(self, place: str, sketch: Sketch, hole: Holes) -> None:
        turned_part = self.features.axis
        grids: list[list[Vec]] = [g.spots for g in hole.groups if g.kind == "grid"]
        circles = [g.middle for g in hole.groups if g.kind == "circle" and g.middle is not None]
        others = [circles, [s for g in hole.groups if g.kind == "free" for s in g.spots]]
        for way, axis in enumerate((sketch.look.u, sketch.look.v)):
            # Two rows of holes, each a grid of its own, are one pair across the rows.
            wide = [spots for spots in grids if np.ptp([float(s @ axis) for s in spots]) > 0.02]
            level = [spot for spots in grids if not any(spots is w for w in wide) for spot in spots]
            for spots in (*wide, level, *others):
                if turned_part is not None:
                    foot = turned_part[1]
                    if all(abs(float((s - foot) @ axis)) < 0.02 for s in spots):
                        continue
                if spots:
                    self._row(place, way, axis, spots, hole.widest / 2)

    def _row(self, place: str, way: int, axis: Vec, spots: list[Vec], clear: float) -> None:
        """The places of some holes along one axis of a view."""
        by_level: dict[float, list[Vec]] = {}
        for spot in spots:
            by_level.setdefault(self.snap(float(spot @ axis)), []).append(spot)
        levels = sorted(by_level)
        low, high = self.ends(axis)
        middle = (low + high) / 2
        even = all(any(abs(a + b - 2 * middle) < 0.01 for b in levels) for a in levels)
        steps = np.diff(levels)

        def ask(a: float, b: float, words: Words | None = None) -> None:
            self.ask(axis, a, b, words, place=place, clear=clear,
                     low_spots=by_level.get(a, []), high_spots=by_level.get(b, []))  # fmt: skip

        datum = self.zero(axis)
        zero = datum if datum in (low, high) else low
        if even:
            self.axes[place].add(way)
        if not even or (datum == zero and len(levels) > 1):
            ask(*sorted((zero, levels[0] if zero == low else levels[-1])))
        if len(levels) > 2 and np.ptp(steps) < 0.01:
            n, step = len(steps), number(float(steps[0]))
            ask(levels[0], levels[-1], [f"{n}x {step} (={number(levels[-1] - levels[0])})"])
        elif even and datum != zero:
            for a, b in zip(levels, reversed(levels), strict=True):
                if a < b:
                    ask(a, b)
        elif len(levels) == 2:
            ask(levels[0], levels[1])
        else:
            for level in levels:
                ask(*sorted((zero, level)))

    def _ladder(self, axis: Vec, levels: set[float]) -> None:
        """The levels of the faces along an axis, each measured once."""
        low, high = self.ends(axis)
        zero = self.zero(axis)
        inner = sorted(level for level in levels if low + 0.05 < level < high - 0.05)
        thin = 0.12 * (high - low)
        for k, level in enumerate(inner):
            mouth = self._mouth(axis, level)
            if mouth is not None:
                self.ask(axis, level, mouth)
                continue
            far = [other for other in inner if 0 < abs(other - level) < thin]
            if zero is None and far and len(inner) > 1:
                # A thin collar is said by its own width, not by two long lengths.
                nearer = [o for o in far if min(o - low, high - o) < min(level - low, high - level)]
                if nearer and (k > 0 or len(inner) > 2):
                    self.ask(axis, nearer[0], level)
                    continue
            mirror = low + high - level
            if level != mirror and any(abs(other - mirror) < 0.01 for other in inner):
                if level < mirror - 0.01:
                    self.ask(axis, level, mirror)
                    for place, sketch in self.sketches.items():
                        for way, other in enumerate((sketch.look.u, sketch.look.v)):
                            if abs(float(other @ axis)) > 0.999:
                                self.axes[place].add(way)
            elif zero is None or abs(level - zero) < 0.01:
                self.ask(axis, low if level - low <= high - level else high, level)
            else:
                self.ask(axis, zero, level)

    def _mouth(self, axis: Vec, level: float) -> float | None:
        """The end of the part a pocket with its floor at `level` opens to. A workshop measures a
        pocket by its depth, not by what is left under it."""
        for flat in self.solid.flats:
            if flat.sunk and abs(float(flat.middle @ axis) - level) < 0.01 and not self._said(flat):
                way = float(flat.out @ axis)
                if abs(way) > 0.999:
                    return self.ends(axis)[1 if way > 0 else 0]
        return None

    def _face_levels(self, axis: Vec) -> set[float]:
        levels = set()
        for flat in self.solid.flats:
            tilt = abs(float(flat.out @ axis))
            if tilt > 0.999:
                if not is_hole_floor(flat, self.features.holes):
                    levels.add(self.snap(float(flat.middle @ axis)))
            elif tilt > 0.01:
                # A slanted face is said by where it starts and where it ends.
                along = [float(corner @ axis) for corner in flat.corners]
                levels |= {self.snap(min(along)), self.snap(max(along))}
        return levels

    def _step_levels(self, axis: Vec) -> set[float]:
        levels = set()
        for flat in self.solid.flats:
            if abs(float(flat.out @ axis)) > 0.999 and not self._said(flat):
                levels.add(self.snap(float(flat.middle @ axis)))
        return levels

    def _said(self, flat: Flat) -> bool:
        """True for the floor of a hole whose depth stands in its callout."""
        holes = [hole for hole in self.features.holes if not hole.boss]
        return is_hole_floor(flat, holes)

    def shared(self) -> dict[str, list[Length]]:
        """Gives each length to the view that shows it best, in mm on the paper."""
        given: dict[str, list[Length]] = {place: [] for place in self.sketches}
        for one in sorted(self.asked, key=lambda asked: (asked.whole, asked.high - asked.low)):
            best: tuple[float, str, Length] | None = None
            for place, sketch in self.sketches.items():
                length = self._in_view(one, sketch)
                if length is None or (one.place and one.place != place):
                    continue
                busy = sum(other.way == length.way for other in given[place])
                seen = self._seen(sketch, length)
                score = (40 * busy if one.whole else 0) + seen + (5 if place == "front" else 0)
                if best is None or score > best[0]:
                    best = score, place, length
            if best:
                given[best[1]].append(best[2])
            else:
                self.sketches["front"].missed.append("".join(map(str, one.words)))
        return given

    @staticmethod
    def _seen(sketch: Sketch, length: Length) -> float:
        """How much of the two edges shows: a length belongs where its faces are seen best."""
        total = 0.0
        for level in (length.low, length.high):
            spans = sketch.spans(length.way, level)
            total += min(sum(b - a for a, b in spans), 20) if spans else -20
        return total

    def _in_view(self, one: Asked, sketch: Sketch) -> Length | None:
        look, scale = sketch.look, sketch.scale
        for way, axis in enumerate((look.u, look.v)):
            same = float(axis @ one.axis)
            if abs(same) < 0.999:
                continue
            ends = []
            for level, spots in ((one.low, one.low_spots), (one.high, one.high_spots)):
                on_paper = level * same * scale
                if spots:
                    off = one.clear * scale + 2
                    rows = [sketch.at(spot)[1 - way] for spot in spots]
                    at: tuple[float, ...] = (min(rows) - off + GAP, max(rows) + off - GAP)
                else:
                    reach = sketch.reach(way, on_paper)
                    if reach is None:
                        return None
                    at = reach
                ends.append((on_paper, at))
            ends.sort(key=lambda end: end[0])
            return Length(
                way, ends[0][0], ends[1][0], one.words, ends[0][1], ends[1][1], whole=one.whole
            )
        return None


def step_lengths(sketch: Sketch, features: Features, snap: Snap, skip: set[int]) -> list[Length]:
    """The diameters of a turned part, in the view that shows its axis level."""
    assert features.axis is not None
    look, scale = sketch.look, sketch.scale
    middle = float(features.axis[1] @ look.v) * scale
    alike: dict[tuple, list[int]] = {}
    for k, step in enumerate(features.steps):
        if k not in skip:
            zone = (features.step_marks[k].fit or {}).get("zone")
            alike.setdefault((snap(2 * step.r), step.inside, zone), []).append(k)
    lengths = []
    for (d, inside, _), places in alike.items():
        if inside and sketch.view.cut is None:
            continue
        step = features.steps[places[0]]
        ends = sorted(
            float((step.foot + step.axis * level) @ look.u) * scale
            for level in (step.low, step.high)
        )
        r = d / 2 * scale
        words = size_words(d, features.step_marks[places[0]], len(places))
        at = (ends[0], ends[1])
        lengths.append(Length(1, middle - r, middle + r, words, at, at, within=at))
    return sorted(lengths, key=lambda length: length.high - length.low)
