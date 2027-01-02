"""Everything that hangs on a leader or sits on a face: hole callouts with their tolerance frames,
bolt circles, radii, datum letters and roughness marks."""

from __future__ import annotations

import itertools
import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field, replace

import numpy as np

from .board import Drawn, On
from .features import Features, Group, Holes, Marks, circle_start
from .lengths import LIFT, size_words
from .sheet import CAP, Arc, Box, Item, Layer, Line, Point, round_point
from .signs import (
    ARROW,
    FRAME,
    arrow,
    control_frame,
    control_width,
    datum,
    roughness,
    roughness_width,
)
from .sketch import Sketch, angle_to
from .solid import NARROW, Solid
from .words import SIZE, Limits, Sign, Words, number, words_box, words_width, write

LINE = 4.6
"""From one line of a callout to the next."""
SHELVES = (7, 12, 18, 25, 33, 42, 52)
"""How far out of the view a leader may end, in mm."""


@dataclass
class Tag:
    """What stands at the end of a leader: lines of words, tolerance frames, a roughness mark and a
    datum letter."""

    rows: list[Words]
    marks: Marks = field(default_factory=Marks)
    round_zone: bool = True
    back: float = 3.0
    """What it costs when the leader runs back under its own shelf."""
    _room: list[Box] | None = None

    @property
    def first_width(self) -> float:
        wide = words_width(self.rows[0]) if self.rows else 0
        if self.marks.ra:
            wide += roughness_width(self.marks.ra["um"]) + 2.5
        return wide

    @property
    def width(self) -> float:
        rest = [words_width(row) for row in self.rows[1:]]
        frames = [control_width(c, self.round_zone) for c in self.marks.controls]
        return max([self.first_width, *rest, *frames])

    def at_elbow(self, elbow: Point) -> list[Item]:
        """What stands where the leader meets the shelf."""
        return []

    def room(self, x: float, shelf: float) -> list[Box]:
        """The boxes of the tag at a place. They are worked out once and then only moved."""
        if self._room is None:
            self._room = self.drawn(0, 0).boxes
        return [(a + x, b + shelf, c + x, d + shelf) for a, b, c, d in self._room]

    def drawn(self, x: float, shelf: float) -> Drawn:
        """The tag with its left end at `x`, its first line on a shelf at height `shelf`."""
        done = Drawn([])
        foot = shelf
        for k, row in enumerate(self.rows):
            small = any(isinstance(run, Limits) for run in row)
            if k == 0:
                y = shelf + LIFT + (0.28 * SIZE if small else 0)
            else:
                y = foot = shelf - LINE * k + 0.9
            done += Drawn(list(write(row, x, y)), [words_box(row, x, y)])
        if self.marks.ra:
            left = x + (words_width(self.rows[0]) + 4.5 if self.rows else 2)
            done += roughness(self.marks.ra["um"], left, shelf + 0.1)
        foot -= 1.2
        for control in self.marks.controls:
            foot -= FRAME
            done += control_frame(control, x, foot, self.round_zone)
        if self.marks.datum:
            if not self.marks.controls and len(self.rows) < 2:
                foot = shelf
            done += datum(self.marks.datum["letter"], (x + 5, foot), (0, -1), 1.5)
        return done


@dataclass
class Target:
    """Where a leader may point: a circle, from `start` to `end` degrees of it, or a stretch of a
    line that is only reached from the side `out`."""

    middle: Point
    r: float = 0
    start: float = 0
    end: float = 360
    line: tuple[Point, Point] | None = None
    out: Point = (0, 1)
    busy: tuple[float, ...] = ()
    """Angles where the circle has a hole: an arrow there would seem to mean the hole."""

    def tip(self, elbow: Point) -> tuple[Point, float] | None:
        """The point of the arrow for a leader from `elbow`, and how much it is liked there."""
        if self.line:
            a, b = np.array(self.line[0]), np.array(self.line[1])
            way, size = b - a, math.dist(*self.line)
            # Lean about 30 degrees from upright, and keep off the corners.
            away = float((np.array(elbow) - a) @ np.array(self.out))
            if away < 3:
                return None
            best = None
            for part in (0.5, 0.3, 0.7, 0.15, 0.85):
                p = a + way * part
                lean = abs(float((np.array(elbow) - p) @ way) / size) / away
                price = abs(lean - 0.6) * 4 + abs(part - 0.5) * 12
                if lean < 2 and (best is None or price < best[1]):
                    best = (float(p[0]), float(p[1])), price
            return best
        angle = angle_to(self.middle, elbow)
        inside = (angle - self.start) % 360 <= self.end - self.start
        if not inside or math.dist(self.middle, elbow) < self.r + 3:
            return None
        near = min((abs((angle - b + 180) % 360 - 180) for b in self.busy), default=90)
        # On a round corner the arrow belongs in its middle: at its end it would point at the side.
        half = (self.end - self.start) / 2
        aside = abs((angle - self.start) % 360 - half) / half if half < 180 else 0
        if aside > 0.75:
            return None
        return round_point(self.middle, self.r, angle), 0.6 * max(0, 20 - near) + 9 * aside**2


def place_tag(sketch: Sketch, targets: Sequence[Target], tag: Tag) -> bool:
    """Puts a tag at the best end of a leader to one of the targets."""
    low, high = sketch.low, sketch.high
    first, whole = tag.first_width, tag.width
    spread = sketch.board.extent()
    tries: list[tuple[float, Callable[[], Drawn]]] = []
    elbows: list[tuple[Point, float]] = []
    for off in SHELVES:
        for y in np.arange(low[1] - off, high[1] + off + 0.1, 4):
            elbows += [((low[0] - off, float(y)), off), ((high[0] + off, float(y)), off)]
        for x in np.arange(low[0] - off + 4, high[0] + off, 5):
            elbows += [((float(x), low[1] - off), off), ((float(x), high[1] + off), off)]
    for elbow, _ in elbows:
        found = []
        for target in targets:
            hit = target.tip(elbow)
            if hit:
                found.append((math.dist(hit[0], elbow) + hit[1], hit[0]))
        for far, tip in sorted(found)[:2]:
            angle = abs(angle_to(tip, elbow))
            slope = min(angle, 180 - angle)
            lean = 0.5 * max(0, 25 - slope) + 0.3 * max(0, slope - 70)
            for way in (1, -1):
                back = tag.back if (elbow[0] - tip[0]) * way < -1 else 0.0
                left = elbow[0] + 1 if way > 0 else elbow[0] - 1 - whole
                wider = max(0, spread[0] - left) + max(0, left + whole - spread[2])
                price = 0.35 * far + 0.5 * max(0, far - 35) + lean + back + 0.3 * wider
                tries.append((price, _leader(tip, elbow, way, left, first, whole, tag)))
    best = sketch.board.best(tries)
    if best is None:
        sketch.missed.append("".join(run for run in tag.rows[0] if isinstance(run, str)))
        return False
    sketch.board.put(best[1])
    return True


def _leader(
    tip: Point, elbow: Point, way: int, left: float, first: float, whole: float, tag: Tag
) -> Callable[[], Drawn]:
    def make() -> Drawn:
        x = left if way > 0 else left + whole - first
        end = x + first if way > 0 else x

        def items() -> list[Item]:
            return [
                Line(tip, elbow, Layer.DIMENSION),
                Line(elbow, (end, elbow[1]), Layer.DIMENSION),
                arrow(tip, elbow),
                *tag.at_elbow(elbow),
                *tag.drawn(x, elbow[1]).items,
            ]

        lines = [
            ((*tip, *elbow), On.DIMENSION),
            ((elbow[0], elbow[1], end, elbow[1]), On.DIMENSION),
        ]
        return Drawn([], tag.room(x, elbow[1]), lines, items, tip)

    return make


def hole_rows(hole: Holes, where: str = "", count: int | None = None) -> list[Words]:
    """A hole in the words of a workshop: "4x ø6.6 THRU", and its counterbore under it. `where` is
    the side it is drilled from, when that is not the side we look at."""
    count = len(hole.spots) if count is None else count
    # A bearing's seat is the wide step of its hole: the fit stands beside that one.
    seat = bool(hole.head and hole.marks.fit and abs(hole.marks.fit["d"] - hole.head[0]) < 0.01)
    marks = replace(hole.marks, fit=None) if seat else hole.marks
    depth: list = []
    if not hole.boss:
        depth = [" THRU"] if hole.depth is None else [" ", Sign.DEPTH, number(hole.depth)]
    if hole.thread:
        first: list = [f"{count}x " if count > 1 else "", hole.thread]
        if marks.fit:
            first.append(f" {marks.fit['zone']}")
    else:
        first = size_words(hole.d, marks, count)
    if hole.long:
        # A slot by its width and its whole length, with no sign of a diameter.
        first = [
            *(run for run in first if run is not Sign.DIAMETER),
            f" x {number(hole.d + hole.long[1])}",
        ]
    side = [f" {where}"] if where and hole.stepped else []
    if not hole.head:
        return [[*first, *depth, *side]]
    d, deep = hole.head
    wide = size_words(d, hole.marks if seat else Marks(), 1)
    if hole.sink:
        head: list = [Sign.COUNTERSINK, " ", *wide, " x 90°"]
    else:
        head = [Sign.COUNTERBORE, " ", *wide, " ", Sign.DEPTH, number(deep)]
    return [[*first, *depth], [*head, *side]]


def call_holes(sketch: Sketch, hole: Holes, both: bool = False) -> None:
    """The callout of holes that are alike. `both` when the same ones stand on the other side."""
    far = float(hole.out @ sketch.look.n) < 0
    r = (hole.head[0] if hole.head and not far else hole.d) / 2 * sketch.scale
    targets = [Target(sketch.at(end), r) for spot in hole.spots for end in hole.ends(spot)]
    where = "BOTH SIDES" if both else "FAR SIDE" if far else ""
    place_tag(sketch, targets, Tag(hole_rows(hole, where), hole.marks, round_zone=not hole.long))


def call_circles(sketch: Sketch, hole: Holes) -> None:
    """A bolt circle by its diameter, how many holes it has, and where the first one is. Holes of
    two kinds or from two sides can share a circle: it is said once."""
    circles = [g for g in hole.groups if g.kind == "circle" and sketch.first_time("said", g)]
    sizes: dict[tuple[float, int], list[Group]] = {}
    for group in circles:
        sizes.setdefault((group.d, len(group.spots)), []).append(group)
    for (d, n), groups in sizes.items():
        many = [f"{len(groups)}x "] if len(groups) > 1 else []
        apart = f" ({n}x {number(360 / n)}°)"
        _first_angle(sketch, groups, d / 2 * sketch.scale, hole.widest / 2 * sketch.scale)
        targets = []
        for group in groups:
            assert group.middle is not None
            u, v = sketch.look.u, sketch.look.v
            busy = tuple(circle_start(spot, group.middle, u, v) for spot in group.spots)
            targets.append(Target(sketch.at(group.middle), d / 2 * sketch.scale, busy=busy))
        place_tag(sketch, targets, Tag([[*many, Sign.DIAMETER, number(d), apart]]))


def _first_angle(sketch: Sketch, groups: list[Group], ring: float, r: float) -> None:
    """The angle from the level or upright middle line to the nearest hole. None when a hole lies
    on such a line: then its place is clear without words."""
    tries: list[tuple[float, Callable[[], Drawn]]] = []
    for k, group in enumerate(groups):
        assert group.middle is not None
        middle = sketch.at(group.middle)
        angles = [circle_start(s, group.middle, sketch.look.u, sketch.look.v) for s in group.spots]
        gap = min(abs((a + 45) % 90 - 45) for a in angles)
        if gap < 0.1:
            return
        for angle in angles:
            for base in (0, 90, 180, 270):
                turn = (angle - base + 180) % 360 - 180
                if abs(abs(turn) - gap) > 0.05:
                    continue
                for more in (4, 7, 10, 14, 19, 25, 32, 40):
                    price = more + k * 2 + (3 if base in (90, 270) else 0)
                    words = f"{len(groups)}x " if len(groups) > 1 else ""
                    words += f"{number(round(gap, 2))}°"
                    tries.append(
                        (price, _angle(middle, ring, r, ring + r + more, base, turn, words))
                    )
    best = sketch.board.best(tries)
    if best:
        sketch.board.put(best[1])


def _angle(
    middle: Point, ring: float, r: float, far: float, base: float, turn: float, words: str
) -> Callable[[], Drawn]:
    def make() -> Drawn:
        start, end = sorted((base, base + turn))
        hole = base + turn
        from_hole = round_point(middle, ring + r + 2.8, hole)
        rays = [
            Line(from_hole, round_point(middle, far + 1.5, hole), Layer.DIMENSION),
            Line(
                round_point(middle, ring + 1, base),
                round_point(middle, far + 1.5, base),
                Layer.DIMENSION,
            ),
        ]
        lean = math.degrees(ARROW / far)
        items: list[Item] = [*rays, Arc(middle, far, start, end, Layer.DIMENSION)]
        for tip, back in ((start, start + lean), (end, end - lean)):
            items.append(arrow(round_point(middle, far, tip), round_point(middle, far, back)))
        wide = words_width([words])
        at = round_point(middle, far, (start + end) / 2)
        side = math.cos(math.radians((start + end) / 2))
        x = at[0] + (1.3 if side >= 0 else -1.3 - wide)
        y = at[1] - CAP * SIZE / 2 + 1.2 * math.sin(math.radians((start + end) / 2))
        items += write([words], x, y)
        arc = [round_point(middle, far, start + (end - start) * k / 6) for k in range(7)]
        lines = [((*a, *b), On.DIMENSION) for a, b in itertools.pairwise(arc)]
        lines += [((*ray.a, *ray.b), On.EXTENSION) for ray in rays]
        return Drawn(items, [words_box([words], x, y)], lines)

    return make


def call_radius(sketch: Sketch, r: float, count: int) -> bool:
    """One leader for round corners that are all alike. False when no view shows one as an arc."""
    targets = [
        Target(item.middle, item.r, item.start, item.end)
        for item in sketch.visible
        if isinstance(item, Arc) and abs(item.r - r * sketch.scale) < 0.02
    ]
    if not targets:
        return False
    many = f"{count}x " if count > 1 else ""
    return place_tag(sketch, targets, Tag([[f"{many}R{number(r)}"]]))


def call_bevel(sketch: Sketch, leg: float, count: int) -> bool:
    targets = []
    for item in sketch.visible:
        if not isinstance(item, Line):
            continue
        x, y = item.b[0] - item.a[0], item.b[1] - item.a[1]
        size = leg * sketch.scale
        if abs(abs(x) - size) < 0.03 and abs(abs(y) - size) < 0.03:
            middle = (item.a[0] + item.b[0]) / 2, (item.a[1] + item.b[1]) / 2
            right = middle[0] > (sketch.low[0] + sketch.high[0]) / 2
            up = middle[1] > (sketch.low[1] + sketch.high[1]) / 2
            out = (0.7 if right else -0.7), (0.7 if up else -0.7)
            targets.append(Target(middle, line=(item.a, item.b), out=out))
    if not targets:
        return False
    many = f"{count}x " if count > 1 else ""
    return place_tag(sketch, targets, Tag([[f"{many}{number(leg)} x 45°"]]))


def call_step(sketch: Sketch, features: Features, k: int, words: Words) -> None:
    """A round step with a tolerance frame: its diameter on a leader, so the frame stands under
    the size and holds for the axis."""
    step, look, scale = features.steps[k], sketch.look, sketch.scale
    ends = sorted(
        float((step.foot + step.axis * level) @ look.u) * scale for level in (step.low, step.high)
    )
    middle = float(step.foot @ look.v) * scale
    targets = []
    for side in (1, -1):
        y = middle + side * step.r * scale
        # A bore is reached from its inside, a shaft from its outside.
        out = (0.0, float(side if not step.inside else -side))
        targets.append(Target((0, y), line=((ends[0], y), (ends[1], y)), out=out))
    place_tag(sketch, targets, Tag([words], features.step_marks[k]))


def mark_face(
    sketch: Sketch,
    way: int,
    level: float,
    sign: int,
    marks: Marks,
    within: tuple[float, float] | None = None,
) -> None:
    """Puts a face's datum letter, tolerance frames and roughness on the line it is seen as. `within`: only on this stretch of it."""
    spans = sketch.solid_spans(way, level)
    if within:
        spans = [(max(a, within[0]), min(b, within[1])) for a, b in spans]
    spans = [span for span in spans if span[1] - span[0] > 3.5]
    if not spans:
        reach = sketch.reach(way, level)
        if reach is None:
            return
        spans = [reach]
    out = (float(sign), 0.0) if way == 0 else (0.0, float(sign))

    def at(along: float, away: float = 0) -> Point:
        return (level + sign * away, along) if way == 0 else (along, level + sign * away)

    low, high = min(s[0] for s in spans), max(s[1] for s in spans)
    places = [
        float(x)
        for a, b in spans
        for x in np.linspace(a + 2, b - 2, max(1, int((b - a) / 3)))
        if b - a > 3.9
    ] or [(low + high) / 2]

    def put(tries: list[tuple[float, Callable[[], Drawn]]]) -> None:
        best = sketch.board.best(tries)
        if best:
            sketch.board.put(best[1])

    if marks.datum:
        letter = marks.datum["letter"]
        tries = []
        for x in places:
            aside = abs(x - (low + 0.85 * (high - low))) * 0.05
            for stem in (1.5, 4, 7, 11, 16, 22):
                make = _call(datum, letter, at(x), out, stem)
                tries.append((aside + stem * 0.6, make))
        put(tries)
    if marks.controls:
        put(_frame_tries(marks, places, at, way, sign, low, high))
    if marks.ra:
        um, tries = marks.ra["um"], []
        for x in places:
            aside = abs(x - (low + 0.25 * (high - low))) * 0.05
            if out == (0.0, 1.0):
                tries.append((aside, _call(roughness, um, x, level + 0.1)))
            tries += _rough_leaders(um, at(x), out, aside + 4)
        put(tries)


def _call(make: Callable[..., Drawn], *args: object) -> Callable[[], Drawn]:
    return lambda: make(*args)


def _stack(controls: list[dict], x: float, middle: float) -> Drawn:
    done = Drawn([])
    foot = middle + FRAME / 2
    for control in controls:
        foot -= FRAME
        done += control_frame(control, x, foot, False)
    return done


def _pointer(points: list[Point]) -> Drawn:
    """A line with an arrow at its first point."""
    items: list[Item] = [arrow(points[0], points[1])]
    lines = []
    for a, b in itertools.pairwise(points):
        items.append(Line(a, b, Layer.DIMENSION))
        lines.append(((*a, *b), On.DIMENSION))
    return Drawn(items, [], lines)


def _frame_tries(
    marks: Marks,
    places: list[float],
    at: Callable[..., Point],
    way: int,
    sign: int,
    low: float,
    high: float,
) -> list[tuple[float, Callable[[], Drawn]]]:
    """A tolerance frame on a leader that stands square on the face."""
    wide = max(control_width(c, False) for c in marks.controls)
    tries = []
    for x in places:
        aside = abs(x - (low + 0.55 * (high - low))) * 0.05
        for away in (8, 11, 15, 20, 26, 33, 41):
            tip, knee = at(x), at(x, away)
            price = aside + away * 0.5
            if way == 0:
                left = knee[0] if sign > 0 else knee[0] - wide
                points = [tip, knee]
                tries.append((price, _framed(points, marks.controls, left, knee[1])))
                continue
            for side in (1, -1):
                end = knee[0] + side * 4, knee[1]
                left = end[0] if side > 0 else end[0] - wide
                tries.append((price, _framed([tip, knee, end], marks.controls, left, knee[1])))
    return tries


def _framed(
    points: list[Point], controls: list[dict], left: float, middle: float
) -> Callable[[], Drawn]:
    return lambda: _pointer(points) + _stack(controls, left, middle)


def _rough_leaders(
    um: float, tip: Point, out: Point, price: float
) -> list[tuple[float, Callable[[], Drawn]]]:
    """A roughness mark on a shelf, for a face that looks down or aside: it must read upright."""
    wide = roughness_width(um) + 3
    tries = []
    for away in (8, 12, 17, 23, 30, 38):
        for aside in (-10, -5, 5, 10):
            x = tip[0] + out[0] * away + (aside if out[0] == 0 else 0)
            y = tip[1] + out[1] * away + (aside if out[0] != 0 else 0)
            for side in (1, -1):

                def make(x: float = x, y: float = y, side: int = side) -> Drawn:
                    left = x if side > 0 else x - wide
                    shelf = _pointer([tip, (x, y), (x + side * wide, y)])
                    return shelf + roughness(um, left + 3.5, y + 0.1)

                # A shelf that runs back over its own leader looks like a Z.
                back = 8 if aside * side < 0 else 0
                tries.append((price + away * 0.5 + back, make))
    return tries


def corner_sizes(solid: Solid) -> dict[tuple[float, tuple], int]:
    """Round corners by radius and by the way they run: how many there are of each. Corners that
    run another way show in another view, so they are counted there."""
    places = {
        (r, tuple(one.axis.round(2) + 0.0), *one.foot.round(1))
        for r, pieces in solid.fillets.items()
        for one in pieces
    }
    sizes: dict[tuple[float, tuple], int] = {}
    for r, axis, *_ in sorted(places, reverse=True):
        sizes[r, axis] = sizes.get((r, axis), 0) + 1
    return sizes


def bevel_sizes(solid: Solid) -> dict[float, int]:
    """Broken edges at 45 degrees by size: how many there are of each."""
    sizes: dict[float, int] = {}
    for bevel in solid.bevels:
        if abs(bevel.leg - bevel.other) < 0.02 and bevel.leg <= NARROW and not bevel.sink:
            leg = round(bevel.leg, 2)
            sizes[leg] = sizes.get(leg, 0) + 1
    return sizes
