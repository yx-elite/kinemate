"""Looks at the shape from one side: which lines show, which are hidden, and what a cut goes
through.

OpenCascade finds the lines. It hands them over in pieces, some twice and some as free curves, so
they are put together again here: a drawing must have one line where the part has one edge, and a
round edge must stay a real circle.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field

import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.BRepLib import BRepLib
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.BRepTools import BRepTools_WireExplorer
from OCP.GeomAbs import GeomAbs_CurveType
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt
from OCP.HLRAlgo import HLRAlgo_Projector
from OCP.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape
from OCP.TopAbs import TopAbs_ShapeEnum
from OCP.TopoDS import TopoDS, TopoDS_Shape

from .sheet import Arc, Circle, Item, Layer, Line, Path, Point, length_of, points_of
from .solid import SoftEdge, Vec, bounds, each, edges_of, faces_of, normal_of, read_solid

NEAR = 5e-3
"""Two points closer than this in mm are one. OpenCascade's free curves are this exact."""


@dataclass(frozen=True)
class Frame:
    """How we look at a part: `u` is right on the paper, `v` is up, and `n` points to our eye."""

    u: Vec
    v: Vec
    n: Vec

    def flat(self, point: Vec) -> Point:
        return float(point @ self.u), float(point @ self.v)

    def below(self) -> Frame:
        """The view from above, which first-angle projection puts below this one."""
        return Frame(self.u, -self.n, self.v)

    def beside(self) -> Frame:
        """The view from the left, which first-angle projection puts at the right."""
        return Frame(self.n, self.v, -self.u)


def frame(u: Vec, v: Vec) -> Frame:
    return Frame(u, v, np.cross(u, v))


@dataclass
class View:
    frame: Frame
    visible: list[Item]
    hidden: list[Item]
    soft: list[tuple[Item, float]]
    """Edges of a narrow chamfer inside the outline, with its width."""
    low: Point
    high: Point
    cut: float | None = None
    """Where along `n` a section is cut, None for a plain view."""
    loops: list[list[Point]] = field(default_factory=list)
    """The cut faces, as closed rows of points. What is inside an odd number of them is solid."""

    @property
    def middle(self) -> Point:
        return (self.low[0] + self.high[0]) / 2, (self.low[1] + self.high[1]) / 2


def item_of(points: list[Point], layer: Layer = Layer.OUTLINE) -> Item | None:
    """The simplest thing that goes through the points: a line, a circle or a fine row."""
    row = np.array(points)
    first, last = row[0], row[-1]
    way = last - first
    length = float(np.hypot(*way))
    if length > NEAR:
        off = np.abs((row - first) @ np.array([-way[1], way[0]]) / length)
        if off.max() < NEAR:
            return Line(tuple(map(float, first)), tuple(map(float, last)), layer)
    spread = np.ptp(row, axis=0)
    if spread.max() < NEAR:
        return None
    if spread.min() < NEAR:  # A circle seen from its side goes there and back on one line.
        k = int(np.argmax(spread))
        low, high = row[np.argmin(row[:, k])], row[np.argmax(row[:, k])]
        return Line(tuple(map(float, low)), tuple(map(float, high)), layer)
    third = len(row) // 3
    a, b, c = row[0], row[third], row[2 * third]
    lines = np.array([b - a, c - a]) * 2
    if abs(np.linalg.det(lines)) > 1e-9:
        sums = np.array([b @ b - a @ a, c @ c - a @ a])
        middle = np.linalg.solve(lines, sums)
        far = np.hypot(*(row - middle).T)
        if np.abs(far - far[0]).max() < NEAR and far[0] < 1e5:
            return _circle(row, middle, float(far.mean()), layer)
    return Path(tuple((float(x), float(y)) for x, y in points), layer)


def _circle(row: np.ndarray, middle: np.ndarray, r: float, layer: Layer) -> Item:
    at = (float(middle[0]), float(middle[1]))
    angles = np.unwrap(np.arctan2(*(row - middle).T[::-1]))
    start, end = math.degrees(angles[0]), math.degrees(angles[-1])
    start, end = min(start, end), max(start, end)
    if end - start > 359.9:
        return Circle(at, r, layer)
    return Arc(at, r, start % 360, start % 360 + end - start, layer)


def _curves(compound: TopoDS_Shape | None) -> list[Item]:
    if compound is None or compound.IsNull():
        return []
    BRepLib.BuildCurves3d_s(compound)
    items = []
    for edge in edges_of(compound):
        curve = BRepAdaptor_Curve(edge)
        a, b = curve.FirstParameter(), curve.LastParameter()
        n = 1 if curve.GetType() == GeomAbs_CurveType.GeomAbs_Line else 48
        points = [curve.Value(a + (b - a) * k / n) for k in range(n + 1)]
        item = item_of([(p.X(), p.Y()) for p in points])
        if item:
            items.append(item)
    return items


Span = tuple[float, float]


def _union(spans: Iterable[Span], near: float) -> list[Span]:
    done: list[Span] = []
    for low, high in sorted(spans):
        if done and low <= done[-1][1] + near:
            done[-1] = done[-1][0], max(done[-1][1], high)
        else:
            done.append((low, high))
    return done


def _without(spans: list[Span], gone: list[Span], near: float) -> list[Span]:
    left = []
    for low, high in spans:
        for a, b in gone:
            if b <= low or a >= high:
                continue
            if a - low > near:
                left.append((low, a))
            low = max(low, b)
        if high - low > near:
            left.append((low, high))
    return left


def _on_line(p: np.ndarray, q: np.ndarray, foot: np.ndarray, way: np.ndarray) -> bool:
    across = np.array([-way[1], way[0]])
    return bool(abs((p - foot) @ across) < NEAR and abs((q - foot) @ across) < NEAR)


def _same_ring(at: np.ndarray, r: float, where: np.ndarray, radius: float) -> bool:
    return bool(np.hypot(*(where - at)) < 2 * NEAR and abs(radius - r) < 2 * NEAR)


class _Tidy:
    """Puts pieces of one line, or of one circle, together, and takes away what lies under others."""

    def __init__(self) -> None:
        self.lines: list[tuple[np.ndarray, np.ndarray, list[list[Span]]]] = []
        self.rings: list[tuple[np.ndarray, float, list[list[Span]]]] = []
        self.paths: list[list[Path]] = [[], [], []]

    def add(self, item: Item, rank: int) -> None:
        match item:
            case Line(a, b):
                p, q = np.array(a), np.array(b)
                line = next((one for one in self.lines if _on_line(p, q, one[0], one[1])), None)
                if line is None:
                    line = p, (q - p) / np.hypot(*(q - p)), [[], [], []]
                    self.lines.append(line)
                foot, way, ranks = line
                ends = sorted((float((p - foot) @ way), float((q - foot) @ way)))
                ranks[rank].append((ends[0], ends[1]))
            case Circle(middle, r) | Arc(middle, r):
                at = np.array(middle)
                ring = next((one for one in self.rings if _same_ring(at, r, one[0], one[1])), None)
                if ring is None:
                    ring = at, r, [[], [], []]
                    self.rings.append(ring)
                ranks = ring[2]
                start, end = (item.start, item.end) if isinstance(item, Arc) else (0.0, 360.0)
                ranks[rank].append((start, min(end, 360.0)))
                if end > 360:
                    ranks[rank].append((0.0, end - 360))
            case Path():
                known = [row for rows in self.paths[: rank + 1] for row in rows]
                if not any(_same(item, other) for other in known):
                    self.paths[rank].append(item)

    def done(self, rank: int, layer: Layer) -> list[Item]:
        """What is left of the items of a rank, when those of the ranks before lie over them."""
        items: list[Item] = []
        for foot, way, ranks in self.lines:
            over = _union([span for spans in ranks[:rank] for span in spans], NEAR)
            for low, high in _without(_union(ranks[rank], NEAR), over, 0.02):
                a, b = foot + way * low, foot + way * high
                items.append(Line((float(a[0]), float(a[1])), (float(b[0]), float(b[1])), layer))
        for middle, r, ranks in self.rings:
            over = _union([span for spans in ranks[:rank] for span in spans], 0.2)
            spans = _without(_union(ranks[rank], 0.2), over, 0.5)
            at = (float(middle[0]), float(middle[1]))
            if spans and spans[0][0] < 0.2 and spans[-1][1] > 359.8:
                if len(spans) == 1:
                    items.append(Circle(at, r, layer))
                    continue
                spans = [*spans[1:-1], (spans[-1][0], spans[0][1] + 360)]
            items += [Arc(at, r, low, high, layer) for low, high in spans]
        return items + [Path(path.points, layer) for path in self.paths[rank]]


def _same(a: Path, b: Path) -> bool:
    k, m = len(a.points) // 2, len(b.points) // 2
    return math.dist(a.points[k], b.points[m]) < 0.02


def _near_row(rows: list[tuple[np.ndarray, float]]) -> Callable[[Item], float | None]:
    """Says if an item lies on one of the rows of points, and how wide that row's face is."""

    # A round row cuts its corners: between two points it passes this far beside the true curve.
    # Without it a big round edge of a chamfer is missed, while the straight ones beside it are not.
    beside = [
        float(np.hypot(*(row[1:-1] - (row[:-2] + row[2:]) / 2).T).max(initial=0)) / 4
        for row, _ in rows
    ]

    def width(item: Item) -> float | None:
        # One point is not enough: another line may end just there.
        points = points_of(item, 20)
        if len(points) > 2:
            spots = [points[len(points) * k // 4] for k in (1, 2, 3)]
        else:
            p, q = np.array(points[0]), np.array(points[-1])
            spots = [p + (q - p) * t for t in (0.2, 0.5, 0.8)]
        at = np.array(spots)[:, None, :]
        for (row, wide), off in zip(rows, beside, strict=True):
            a, way = row[:-1], row[1:] - row[:-1]
            size = np.maximum((way**2).sum(axis=1), 1e-12)
            t = np.clip(((at - a) * way).sum(axis=2) / size, 0, 1)
            far = np.linalg.norm(a + way * t[..., None] - at, axis=2).min(axis=1)
            if far.max() < max(NEAR, 0.004 * wide) + off:
                return wide
        return None

    return width


def _rows(soft: list[SoftEdge], look: Frame, way: int) -> list[tuple[np.ndarray, float]]:
    """The soft edges whose two faces both look to us (`way` 1) or both away (-1)."""
    found = []
    for edge in soft:
        if all(float(out @ look.n) * way > 0.02 for out in edge.outs):
            found.append((np.array([look.flat(p) for p in edge.points]), edge.width))
    return found


def _lines(shape: TopoDS_Shape, look: Frame) -> HLRBRep_HLRToShape:
    # Marks where a round face closes on itself as smooth, or that seam is drawn like an edge.
    BRepLib.EncodeRegularity_s(shape)
    algo = HLRBRep_Algo()
    algo.Add(shape)
    eye = gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(*map(float, look.n)), gp_Dir(*map(float, look.u)))
    algo.Projector(HLRAlgo_Projector(eye))
    algo.Update()
    algo.Hide()
    return HLRBRep_HLRToShape(algo)


def cut_away(shape: TopoDS_Shape, look: Frame, at: float) -> TopoDS_Shape:
    """The shape without what stands between our eye and the plane `at` along `n`."""
    low, high = bounds(shape)
    far = float(np.linalg.norm(high - low)) + 10
    middle = (low + high) / 2
    foot = middle + look.n * (at - float(middle @ look.n)) - (look.u + look.v) * far
    eye = gp_Ax2(
        gp_Pnt(*map(float, foot)), gp_Dir(*map(float, look.n)), gp_Dir(*map(float, look.u))
    )
    away = BRepPrimAPI_MakeBox(eye, 2 * far, 2 * far, 2 * far).Shape()
    return BRepAlgoAPI_Cut(shape, away).Shape()


def _loops(shape: TopoDS_Shape, look: Frame, at: float) -> list[list[Point]]:
    loops = []
    for face in faces_of(shape):
        point, out = normal_of(face)
        if float(out @ look.n) < 0.9999 or abs(float(point @ look.n) - at) > 1e-4:
            continue
        for wire in each(face, TopAbs_ShapeEnum.TopAbs_WIRE):
            walk = BRepTools_WireExplorer(TopoDS.Wire(wire))
            row: list[Point] = []
            while walk.More():
                curve = BRepAdaptor_Curve(walk.Current())
                a, b = curve.FirstParameter(), curve.LastParameter()
                n = 1 if curve.GetType() == GeomAbs_CurveType.GeomAbs_Line else 64
                points = [curve.Value(a + (b - a) * k / n) for k in range(n + 1)]
                flat = [look.flat(np.array([p.X(), p.Y(), p.Z()])) for p in points]
                # An edge may run against the wire, so start at the end that touches the last one.
                if (row and math.dist(row[-1], flat[0]) > math.dist(row[-1], flat[-1])) or (
                    not row and walk.Orientation().name == "TopAbs_REVERSED"
                ):
                    flat.reverse()
                row += flat
                walk.Next()
            loops.append(row)
    return loops


def look_at(
    shape: TopoDS_Shape, look: Frame, cut: float | None = None, soft: list[SoftEdge] | None = None
) -> View:
    """The view of a shape in a frame, or the section through it at `cut` along the frame's n."""
    loops: list[list[Point]] = []
    if cut is not None:
        shape = cut_away(shape, look, cut)
        loops = _loops(shape, look, cut)
        soft = None
    soft = read_solid(shape).soft if soft is None else soft
    lines = _lines(shape, look)
    inner = _near_row(_rows(soft, look, 1))
    behind = _near_row(_rows(soft, look, -1))
    tidy = _Tidy()
    widths: list[tuple[Item, float]] = []
    for item in _curves(lines.VCompound()) + _curves(lines.OutLineVCompound()):
        wide = inner(item)
        tidy.add(item, 0 if wide is None else 1)
        if wide is not None:
            widths.append((item, wide))
    if cut is None:
        for item in _curves(lines.HCompound()) + _curves(lines.OutLineHCompound()):
            if behind(item) is None and inner(item) is None:
                tidy.add(item, 2)
    wide_of = max((w for _, w in widths), default=0.0)
    visible = tidy.done(0, Layer.OUTLINE)
    points = [p for item in visible for p in points_of(item, 2)]
    xs, ys = zip(*points, strict=True)
    return View(
        frame=look,
        visible=visible,
        hidden=tidy.done(2, Layer.HIDDEN),
        soft=[(item, wide_of) for item in tidy.done(1, Layer.THIN)],
        low=(min(xs), min(ys)),
        high=(max(xs), max(ys)),
        cut=cut,
        loops=loops,
    )


def picture(shape: TopoDS_Shape, look: Frame, soft: list[SoftEdge]) -> tuple[list[Item], float]:
    """The lines that show in a slanted view, with smooth and broken edges thin, and how long all
    the lines are that it hides."""
    lines = _lines(shape, look)
    inner = _near_row(_rows(soft, look, 1))
    tidy = _Tidy()
    for item in _curves(lines.VCompound()) + _curves(lines.OutLineVCompound()):
        tidy.add(item, 0 if inner(item) is None else 1)
    for item in _curves(lines.Rg1LineVCompound()):
        tidy.add(item, 1)
    hides = sum(map(length_of, _curves(lines.HCompound())))
    return tidy.done(0, Layer.OUTLINE) + tidy.done(1, Layer.THIN), hides


def hatch(loops: list[list[Point]], gap: float) -> list[Line]:
    """Slanted lines over what is inside the loops, `gap` apart: the sign of cut material."""
    turn = math.radians(45)
    cos, sin = math.cos(turn), math.sin(turn)
    rows = []
    for loop in loops:
        row = np.array(loop)
        rows.append(np.column_stack((row[:, 0] * cos + row[:, 1] * sin,
                                     row[:, 1] * cos - row[:, 0] * sin)))  # fmt: skip
    if not rows:
        return []
    low = min(row[:, 1].min() for row in rows)
    high = max(row[:, 1].max() for row in rows)
    items: list[Line] = []
    for k in range(math.ceil(low / gap), math.floor(high / gap) + 1):
        level = k * gap + 1e-7
        hits: list[float] = []
        for row in rows:
            a, b = row, np.roll(row, -1, axis=0)
            over = (a[:, 1] > level) != (b[:, 1] > level)
            a, b = a[over], b[over]
            hits += list(a[:, 0] + (level - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1]))
        hits.sort()
        for start, end in zip(hits[::2], hits[1::2], strict=False):
            if end - start > 0.3:
                p = (start * cos - level * sin, start * sin + level * cos)
                q = (end * cos - level * sin, end * sin + level * cos)
                items.append(Line(p, q, Layer.HATCH))
    return items
