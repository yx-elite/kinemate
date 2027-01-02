"""One view on the paper, with the lines it has before any word is written: its outline, its hidden
lines, its hatching, its centre lines, its threads and the mark of the cut."""

from __future__ import annotations

import math

import numpy as np

from .board import Board, Drawn, On, segments_of
from .features import Features, Group, Holes
from .sheet import Arc, Circle, Item, Layer, Line, Point, placed, points_of
from .signs import arrow
from .solid import Solid, Vec, depth_from
from .teeth import outside, teeth_lines
from .views import Frame, View, hatch
from .words import write

HATCH_GAP = 2.6
OVER = 3.0
"""How far a centre line stands out of what it is the middle of."""
MARK = 5.0
"""The thick ends of a cutting line."""


class Sketch:
    def __init__(
        self, place: str, view: View, scale: float, features: Features, solid: Solid
    ) -> None:
        self.place = place
        self.solid = solid
        self.view = view
        self.scale = scale
        self.features = features
        self.board = Board()
        self.missed: list[str] = []
        """What found no place at all. Never empty by silence: the report names it."""
        self.low = view.low[0] * scale, view.low[1] * scale
        self.high = view.high[0] * scale, view.high[1] * scale
        self.visible = placed(view.visible, 0, 0, scale)
        self.hidden = placed(view.hidden, 0, 0, scale)
        self._spans: dict[tuple[int, float], list[tuple[float, float]]] = {}
        self._centred: set[tuple[int, float]] = set()
        self._circles: set[tuple[str, float, frozenset[Point]]] = set()

    @property
    def look(self) -> Frame:
        return self.view.frame

    def at(self, point: Vec) -> Point:
        u, v = self.look.flat(point)
        return u * self.scale, v * self.scale

    def faces_us(self, hole: Holes) -> bool:
        """True when a hole is seen as a circle in this view, from either side."""
        return abs(float(hole.out @ self.look.n)) > 0.999

    def first_time(self, what: str, group: Group) -> bool:
        """True the first time this view draws or says (`what`) a bolt circle. Another group with
        its holes at the same places is the same circle here."""
        assert group.middle is not None
        spots = frozenset(
            (round(x, 1) + 0.0, round(y, 1) + 0.0) for x, y in map(self.at, group.spots)
        )
        key = what, round(group.d, 2), spots
        known = key in self._circles
        self._circles.add(key)
        return not known

    def spans(self, way: int, level: float) -> list[tuple[float, float]]:
        """The stretches of visible line that lie square to `way` at `level` on the paper."""
        key = way, round(level, 2)
        if key not in self._spans:
            found = []
            for item in self.visible:
                if not isinstance(item, Line):
                    continue
                if abs(item.a[way] - level) < 0.02 and abs(item.b[way] - level) < 0.02:
                    other = 1 - way
                    found.append(tuple(sorted((item.a[other], item.b[other]))))
            self._spans[key] = sorted(found)
        return self._spans[key]

    def solid_spans(self, way: int, level: float) -> list[tuple[float, float]]:
        """Like `spans`, but in a section only where the edge has cut material behind it. The rim of
        a bore shows there too, and a mark on it would hang over a hole."""
        if self.view.cut is None:
            return self.spans(way, level)
        found = []
        for loop in self.view.loops:
            for a, b in zip(loop, [*loop[1:], loop[0]], strict=True):
                p, q = a[way] * self.scale, b[way] * self.scale
                if abs(p - level) < 0.02 and abs(q - level) < 0.02:
                    ends = a[1 - way] * self.scale, b[1 - way] * self.scale
                    found.append((min(ends), max(ends)))
        return sorted(found) or self.spans(way, level)

    def reach(self, way: int, level: float) -> tuple[float, float] | None:
        """The lowest and the highest point at `level`, where extension lines can start. A hidden
        edge is only taken when no visible one is there."""
        for items in (self.visible, self.hidden):
            found = [
                point[1 - way]
                for item in items
                for point in points_of(item, 2)
                if abs(point[way] - level) < 0.02
            ]
            if found:
                return min(found), max(found)
        return None

    def start(self, axes: set[int]) -> None:
        """Draws the bare view. `axes` says which middle lines of the part are needed: 0 for the
        upright one, 1 for the level one."""
        view, scale = self.view, self.scale
        soft = [item for item, wide in view.soft if wide * scale > 0.7]
        edges = placed(soft, 0, 0, scale)
        hidden = self.hidden
        loops = [[(x * scale, y * scale) for x, y in loop] for loop in view.loops]
        cut = hatch(loops, HATCH_GAP)
        teeth: list[Item] = []
        for one in self.features.teeth:
            found, zones = teeth_lines(one, self.look, scale, view.cut)
            teeth += found
            for zone in zones:
                cut = [piece for line in cut for piece in outside(line, zone)]
        rings = [item for item in self.visible if isinstance(item, Circle)]
        others = [item for item in self.visible if not isinstance(item, Circle)]
        lines = segments_of(others + edges, On.OUTLINE) + segments_of(rings, On.HOLE, 24)
        lines += segments_of(hidden, On.HIDDEN) + segments_of(cut, On.HATCH)
        self.board.put(Drawn(cut + hidden + edges + self.visible, [], lines))
        centre = self._centre_lines(axes) + teeth
        threads = self._threads()
        lines = segments_of(centre, On.CENTRE) + segments_of(threads, On.OUTLINE)
        self.board.put(Drawn(centre + threads, [], lines))

    def _middle_line(self, way: int, level: float, low: float, high: float) -> list[Item]:
        """A centre line at `level`, once: many holes can share one."""
        key = way, round(level, 1)
        if key in self._centred:
            return []
        self._centred.add(key)
        a, b = ((level, low), (level, high)) if way == 0 else ((low, level), (high, level))
        return [Line(a, b, Layer.CENTRE)]

    def _centre_lines(self, axes: set[int]) -> list[Item]:
        items: list[Item] = []
        low, high = self.low, self.high
        for way in sorted(axes):
            middle = (low[way] + high[way]) / 2
            other = 1 - way
            items += self._middle_line(way, middle, low[other] - OVER, high[other] + OVER)
        for hole in self.features.holes:
            items += self._round_centres(hole) if self.faces_us(hole) else self._axes_of(hole)
        return items

    def _round_centres(self, hole: Holes) -> list[Item]:
        """A cross through each hole. On a bolt circle the circle itself is one of its lines."""
        items: list[Item] = []
        r = hole.widest / 2 * self.scale + 2
        for group in hole.groups:
            if group.kind == "circle" and group.middle is not None:
                if not self.first_time("drawn", group):
                    continue
                middle, ring = self.at(group.middle), group.d / 2 * self.scale
                items.append(Circle(middle, ring, Layer.CENTRE))
                for spot in map(self.at, group.spots):
                    x, y = (spot[0] - middle[0]) / ring, (spot[1] - middle[1]) / ring
                    a = spot[0] - x * r, spot[1] - y * r
                    items.append(Line(a, (spot[0] + x * r, spot[1] + y * r), Layer.CENTRE))
                items += self._cross(middle, 2.5)
                continue
            for spot in map(self.at, group.spots):
                items += self._cross(spot, r)
        return items

    def _cross(self, spot: Point, r: float) -> list[Item]:
        items: list[Item] = []
        for way in (0, 1):
            whole = (way, round(spot[way], 1)) in self._centred
            if not whole:
                a = (spot[0], spot[1] - r) if way == 0 else (spot[0] - r, spot[1])
                b = (spot[0], spot[1] + r) if way == 0 else (spot[0] + r, spot[1])
                items.append(Line(a, b, Layer.CENTRE))
        return items

    def _axes_of(self, hole: Holes) -> list[Item]:
        """The middle line of each hole that is seen from its side. In a section only the cut
        ones: the others don't show."""
        items: list[Item] = []
        way = 1 if abs(float(hole.out @ self.look.u)) > 0.999 else 0
        if abs(float(hole.out @ (self.look.v if way == 0 else self.look.u))) < 0.999:
            return []
        for spot in hole.spots:
            if self.view.cut is not None and abs(float(spot @ self.look.n) - self.view.cut) > 0.01:
                continue
            at, out = self.at(spot), self.at(hole.out)
            sign = 1 if out[1 - way] > 0 else -1
            known = None if hole.boss else depth_from(self.solid, spot, hole.out)
            deep = (known or hole.depth or 0) * self.scale
            ends = sorted((at[1 - way] + sign * OVER, at[1 - way] - sign * (deep + OVER)))
            items += self._middle_line(way, at[way], ends[0], ends[1])
        return items

    def _threads(self) -> list[Item]:
        """ISO 6410: the thread itself is a thin line, three quarters of a circle from its end."""
        items: list[Item] = []
        for hole in self.features.holes:
            if not hole.thread:
                continue
            # Closer than 0.7 mm the two lines run into one on paper, so ISO 6410 keeps them apart.
            r = max(hole.outer, hole.d + 2 * 0.7 / self.scale) / 2 * self.scale
            if self.faces_us(hole):
                ours = float(hole.out @ self.look.n) > 0
                if ours or hole.depth is None:
                    items += [Arc(self.at(s), r, 100, 370, Layer.THIN) for s in hole.spots]
                continue
            if self.view.cut is None:
                continue
            for spot in hole.spots:
                if abs(float(spot @ self.look.n) - self.view.cut) > 0.01:
                    continue
                items += self._cut_thread(hole, spot, r)
        return items

    def _cut_thread(self, hole: Holes, spot: Vec, r: float) -> list[Item]:
        x, y = self.at(spot)
        out = np.array(self.at(hole.out))
        out /= np.hypot(*out) or 1
        deep = (hole.depth or depth_from(self.solid, spot, hole.out) or 0) * self.scale
        items: list[Item] = []
        for side in (-1, 1):
            a = x - out[1] * r * side, y + out[0] * r * side
            b = a[0] - out[0] * deep, a[1] - out[1] * deep
            items.append(Line((float(a[0]), float(a[1])), (float(b[0]), float(b[1])), Layer.THIN))
        return items

    def mark_cut(self, section: View, levels: list[tuple[int, float]]) -> None:
        """Draws where the section is cut: a dash-dot line with thick ends, and arrows that point
        the way we look. `levels` are where extension lines will run: the letters keep off them."""
        assert section.cut is not None
        way = 0 if abs(float(section.frame.n @ self.look.u)) > 0.9 else 1
        ahead = self.look.u if way == 0 else self.look.v
        level = section.cut * float(section.frame.n @ ahead) * self.scale
        toward = -float(section.frame.n @ ahead)
        other = 1 - way
        ends = [end for axis, end in levels if axis == way]
        long = max(
            (8, 11, 6, 14, 17),
            key=lambda n: min(
                [3.0, *(abs(level - toward * (n + 2.9) - end) for end in ends)],
            ),
        )

        def at(along: float, across: float) -> Point:
            return (across, along) if way == 0 else (along, across)

        low, high = self.low[other], self.high[other]
        items: list[Item] = []
        if (way, round(level, 1)) not in self._centred:
            items.append(Line(at(low - OVER, level), at(high + OVER, level), Layer.CENTRE))
        boxes = []
        for end, sign in ((low, -1), (high, 1)):
            near, far = end + sign * OVER, end + sign * (OVER + MARK)
            items.append(Line(at(near, level), at(far, level), Layer.OUTLINE))
            middle = (near + far) / 2
            tail = level - toward * long
            items.append(Line(at(middle, level - toward * 2), at(middle, tail), Layer.DIMENSION))
            items.append(arrow(at(middle, level - toward * 0.25), at(middle, tail), 3.6))
            letter = at(middle, tail - toward * 2.9)
            items += write(["A"], letter[0], letter[1] - 1.8, 5, "middle")
            boxes.append((letter[0] - 1.9, letter[1] - 1.9, letter[0] + 1.9, letter[1] + 1.9))
        firm = [item for item in items if isinstance(item, Line)]
        self.board.put(Drawn(items, boxes, segments_of(firm, On.DIMENSION)))

    def name_section(self) -> None:
        """Writes "A-A" over the section, where nothing else stands."""
        middle = (self.low[0] + self.high[0]) / 2
        tries = []
        for up in np.arange(5, 60, 1.5):
            for aside in (0, 20, -20, 40, -40):
                x, y = middle + aside, self.high[1] + float(up)

                def make(x: float = x, y: float = y) -> Drawn:
                    return Drawn(
                        write(["A-A"], x, y, 5, "middle"), [(x - 6, y - 1.2, x + 6, y + 3.6)]
                    )

                tries.append((float(up) + abs(aside), make))
        found = self.board.best(tries)
        if found:
            self.board.put(found[1])


def angle_to(a: Point, b: Point) -> float:
    return math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
