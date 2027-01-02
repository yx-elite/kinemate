"""What the finished shape says about itself: its flat faces, its round ones and its broken edges.

The plan knows the blocks and the holes. What the part's own code added, such as a rib or round
corners, is only in the shape, so it is read from there.
"""

from __future__ import annotations

import itertools
import math
from collections import defaultdict
from collections.abc import Callable, Iterator
from dataclasses import dataclass

import numpy as np
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.BRepGProp import BRepGProp, BRepGProp_Face
from OCP.BRepTools import BRepTools
from OCP.GeomAbs import GeomAbs_SurfaceType as Kind
from OCP.gp import gp_Dir, gp_Lin, gp_Pnt, gp_Vec
from OCP.GProp import GProp_GProps
from OCP.IntCurvesFace import IntCurvesFace_ShapeIntersector
from OCP.TopAbs import TopAbs_ShapeEnum, TopAbs_State
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS, TopoDS_Edge, TopoDS_Face, TopoDS_Shape

Vec = np.ndarray

NARROW = 5.0
#: mm: the sink of a countersunk M16 is longer than that.
WIDE_SINK = 9.0
"""A slanted face is a broken edge up to this size in mm. A bigger one is a shape of its own."""


@dataclass
class Flat:
    """A flat face: which way out it looks, and the corners round it."""

    out: Vec
    corners: list[Vec]
    middle: Vec
    sunk: bool = False
    """True for the floor of a pocket: there is material all round it, so no side shows it."""
    edge_on: tuple[int, ...] = ()
    """The axes along which the face is a piece of the outline: nothing stands before or behind it."""


@dataclass
class Round:
    """A piece of a cylinder about `axis`, from `low` to `high` along it. `inside`: a bore."""

    axis: Vec
    foot: Vec
    r: float
    low: float
    high: float
    degrees: float
    inside: bool


@dataclass
class Bevel:
    """A chamfer: how far it cuts back along each of its two faces."""

    leg: float
    other: float
    middle: Vec
    about: Vec | None
    """The axis of a round one, None for a straight one."""
    r: float = 0
    sink: bool = False
    """The seat of a countersunk head."""


@dataclass
class SoftEdge:
    """An edge of a narrow face, with the way out of both faces beside it."""

    points: list[Vec]
    outs: tuple[Vec, Vec]
    width: float


@dataclass
class Solid:
    low: Vec
    high: Vec
    volume: float
    flats: list[Flat]
    rounds: list[Round]
    fillets: dict[float, list[Round]]
    rings: list[float]
    """The radii of round edges that run round a circle."""
    bevels: list[Bevel]
    soft: list[SoftEdge]
    solid_at: Callable[[Vec], bool]
    """True where there is material. Slow: ask for a few points only."""


def depth_from(solid: Solid, spot: Vec, out: Vec) -> float | None:
    """How deep a hole goes from `spot` until it leaves the material, steps and all."""
    near = 0.05 + max((bevel.leg for bevel in solid.bevels), default=0)
    spans = []
    for one in solid.rounds:
        way = spot - one.foot
        beside = float(np.linalg.norm(way - one.axis * float(way @ one.axis)))
        if one.inside and abs(float(one.axis @ out)) > 0.999 and beside < 0.05:
            ends = [-float((one.axis * level - spot) @ out) for level in (one.low, one.high)]
            # `foot` is square to the axis, so levels along it are levels of the part.
            spans.append((min(ends), max(ends)))
    deep = 0.0
    for low, high in sorted(spans):
        if low > deep + near:
            break
        deep = max(deep, high)
    return deep or None


def each(shape: TopoDS_Shape, kind: TopAbs_ShapeEnum) -> Iterator[TopoDS_Shape]:
    walk = TopExp_Explorer(shape, kind)
    while walk.More():
        yield walk.Current()
        walk.Next()


def faces_of(shape: TopoDS_Shape) -> list[TopoDS_Face]:
    return [TopoDS.Face(f) for f in each(shape, TopAbs_ShapeEnum.TopAbs_FACE)]


def edges_of(shape: TopoDS_Shape) -> list[TopoDS_Edge]:
    found = (TopoDS.Edge(e) for e in each(shape, TopAbs_ShapeEnum.TopAbs_EDGE))
    return [edge for edge in found if not BRep_Tool.Degenerated_s(edge)]


def vec(p: gp_Pnt | gp_Dir) -> Vec:
    return np.array([p.X(), p.Y(), p.Z()])


def along_edge(edge: TopoDS_Edge, steps: int) -> list[Vec]:
    curve = BRepAdaptor_Curve(edge)
    a, b = curve.FirstParameter(), curve.LastParameter()
    return [vec(curve.Value(a + (b - a) * k / steps)) for k in range(steps + 1)]


def bounds(shape: TopoDS_Shape) -> tuple[Vec, Vec]:
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, box, False, False)
    return vec(box.CornerMin()), vec(box.CornerMax())


def volume_of(shape: TopoDS_Shape) -> float:
    props = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, props)
    return props.Mass()


def normal_of(face: TopoDS_Face, at: tuple[float, float] | None = None) -> tuple[Vec, Vec]:
    """A point of a face and the way out of the part there."""
    if at is None:
        u0, u1, v0, v1 = BRepTools.UVBounds_s(face)
        at = (u0 + u1) / 2, (v0 + v1) / 2
    point, out = gp_Pnt(), gp_Vec()
    BRepGProp_Face(face).Normal(*at, point, out)
    n = vec(out)
    return vec(point), n / (np.linalg.norm(n) or 1)


def _corners(face: TopoDS_Face) -> list[Vec]:
    return [p for edge in edges_of(face) for p in along_edge(edge, 8)]


def _round(face: TopoDS_Face, surface: BRepAdaptor_Surface) -> Round:
    cylinder = surface.Cylinder()
    axis, foot = vec(cylinder.Axis().Direction()), vec(cylinder.Axis().Location())
    # One way round for all, so two halves of one bore have the same axis.
    if axis[np.argmax(np.abs(axis))] < 0:
        axis = -axis
    foot = foot - axis * float(foot @ axis)
    along = [float(p @ axis) for p in _corners(face)]
    u0, u1, _, _ = BRepTools.UVBounds_s(face)
    point, out = normal_of(face)
    inside = float(out @ (point - foot - axis * float(point @ axis))) < 0
    return Round(
        axis, foot, cylinder.Radius(), min(along), max(along), math.degrees(u1 - u0), inside
    )


def _bevel_of_cone(face: TopoDS_Face, surface: BRepAdaptor_Surface) -> Bevel | None:
    cone = surface.Cone()
    axis, foot = vec(cone.Axis().Direction()), vec(cone.Axis().Location())
    corners = _corners(face)
    along = [float((p - foot) @ axis) for p in corners]
    wide = [float(np.linalg.norm(p - foot - axis * float((p - foot) @ axis))) for p in corners]
    leg, other = max(along) - min(along), max(wide) - min(wide)
    most = WIDE_SINK if abs(leg - other) < 0.02 else NARROW
    if min(wide) < 1e-3 or max(leg, other) > most:
        return None  # The tip of a drill, or a cone the part needs as a cone.
    middle = foot + axis * (max(along) + min(along)) / 2
    return Bevel(leg, other, middle, axis, max(wide))


def _bevel_of_flat(flat: Flat) -> Bevel | None:
    ways = [k for k in range(3) if abs(flat.out[k]) > 0.05]
    if len(ways) != 2:
        return None
    sizes = [float(np.ptp([p[k] for p in flat.corners])) for k in ways]
    return Bevel(*sizes, flat.middle, None) if max(sizes) <= NARROW else None


def _is_strip(flat: Flat) -> bool:
    """Is it a broken edge that runs aslant, or the small corner where three of them meet? It has no size of its own."""
    if min(abs(flat.out)) < 0.05:
        return False
    corners = np.array(flat.corners) - np.mean(flat.corners, axis=0)
    across = np.linalg.svd(corners, full_matrices=False)[2][1]
    return bool(np.ptp(corners @ across) <= NARROW)


def _soft_edges(shape: TopoDS_Shape, narrow: dict[int, float]) -> list[SoftEdge]:
    """The edges that touch a narrow face. `narrow` holds the widths by the face's hash."""
    beside: dict[int, list[tuple[TopoDS_Edge, TopoDS_Face]]] = defaultdict(list)
    for face in faces_of(shape):
        for edge in edges_of(face):
            beside[hash(edge)].append((edge, face))
    soft = []
    for pairs in beside.values():
        widths = [narrow[hash(face)] for _, face in pairs if hash(face) in narrow]
        seam = len({hash(face) for _, face in pairs}) < 2
        if len(pairs) != 2 or seam or not widths:
            continue
        outs = []
        for edge, face in pairs:
            start, end = BRep_Tool.Range_s(edge, face)
            flat = BRep_Tool.CurveOnSurface_s(edge, face, start, end)
            at = flat.Value((start + end) / 2)
            outs.append(normal_of(face, (at.X(), at.Y()))[1])
        soft.append(SoftEdge(along_edge(pairs[0][0], 96), (outs[0], outs[1]), min(widths)))
    return soft


def read_solid(shape: TopoDS_Shape) -> Solid:
    low, high = bounds(shape)
    flats: list[Flat] = []
    bores: dict[tuple[float, ...], list[tuple[Round, int]]] = defaultdict(list)
    rings: list[float] = []
    bevels: list[Bevel] = []
    narrow: dict[int, float] = {}
    for face in faces_of(shape):
        surface = BRepAdaptor_Surface(face)
        match surface.GetType():
            case Kind.GeomAbs_Plane:
                middle, out = normal_of(face)
                flat = Flat(out, _corners(face), middle)
                bevel = _bevel_of_flat(flat)
                if bevel:
                    bevels.append(bevel)
                    narrow[hash(face)] = bevel.leg
                elif _is_strip(flat):
                    narrow[hash(face)] = NARROW
                else:
                    flats.append(flat)
            case Kind.GeomAbs_Cylinder:
                one = _round(face, surface)
                key = (*one.axis.round(4), *one.foot.round(3), round(one.r, 3), one.inside)
                bores[key].append((one, hash(face)))
            case Kind.GeomAbs_Cone:
                bevel = _bevel_of_cone(face, surface)
                if bevel:
                    bevels.append(bevel)
                    narrow[hash(face)] = bevel.leg
            case Kind.GeomAbs_Torus:
                rings.append(round(surface.Torus().MinorRadius(), 2))
                narrow[hash(face)] = surface.Torus().MinorRadius()
    _mark_pockets(shape, flats, low, high)
    rounds: list[Round] = []
    fillets: dict[float, list[Round]] = defaultdict(list)
    for pieces in bores.values():
        for run in _runs([piece for piece, _ in pieces]):
            if sum(p.degrees for p in run) > 359:
                first = run[0]
                ends = min(p.low for p in run), max(p.high for p in run)
                rounds.append(Round(first.axis, first.foot, first.r, *ends, 360, first.inside))
            else:
                fillets[round(run[0].r, 2)] += run
    return Solid(
        low,
        high,
        volume_of(shape),
        flats,
        rounds,
        dict(fillets),
        rings,
        bevels,
        _soft_edges(shape, narrow),
        _Probe(shape).solid_at,
    )


class _Probe:
    """Says where the part has material. It shoots a line and asks only between the faces the line
    meets: asking point by point takes OpenCascade half a minute for a block with crossing bores."""

    def __init__(self, shape: TopoDS_Shape) -> None:
        self._inside = BRepClass3d_SolidClassifier(shape)
        self._faces = IntCurvesFace_ShapeIntersector()
        self._faces.Load(shape, 1e-4)

    def solid_at(self, point: Vec) -> bool:
        self._inside.Perform(gp_Pnt(*map(float, point)), 1e-4)
        return self._inside.State() == TopAbs_State.TopAbs_IN

    def solid_along(self, eye: Vec, way: int, start: float, end: float) -> bool:
        """True when a line through our eye along axis `way` meets material between two heights."""
        axis = np.eye(3)[way]
        foot = np.where(axis > 0, 0, eye)
        low, high = sorted((float(start), float(end)))
        line = gp_Lin(gp_Pnt(*map(float, foot)), gp_Dir(*map(float, axis)))
        self._faces.Perform(line, low, high)
        met = [self._faces.WParameter(k + 1) for k in range(self._faces.NbPnt())]
        stops = [low, *sorted(met), high]
        return any(
            b - a > 0.05 and self.solid_at(foot + axis * (a + b) / 2)
            for a, b in itertools.pairwise(stops)
        )


def _walled(probe: _Probe, eye: Vec, k: int, low: Vec, high: Vec) -> bool:
    """True when there is material on all four sides of a point, looking square to axis `k`."""
    return all(
        probe.solid_along(eye, way, eye[way], end[way])
        for way in ((k - 1) % 3, (k + 1) % 3)
        for end in (low, high)
    )


def _mark_pockets(shape: TopoDS_Shape, flats: list[Flat], low: Vec, high: Vec) -> None:
    """Looks out from just above each face: a floor with material on all four sides is a pocket, and
    a face with nothing in the way is a piece of the outline."""
    probe = _Probe(shape)
    solid_at = probe.solid_at
    for flat in flats:
        k = int(np.argmax(np.abs(flat.out)))
        level = float(flat.middle[k])
        if abs(flat.out[k]) < 0.999 or min(level - low[k], high[k] - level) < 0.05:
            continue
        # The middle of the corners may lie in a hole or under a rib, so a few more points between it
        # and the corners are asked, and only those that stand free on the floor count.
        middle = np.mean(flat.corners, axis=0)
        some = flat.corners[:: max(1, len(flat.corners) // 8)]
        spots = [middle, *(middle + (corner - middle) * 0.9 for corner in some)]
        eyes = [
            spot + flat.out * 0.2
            for spot in spots
            if solid_at(spot - flat.out * 0.05) and not solid_at(spot + flat.out * 0.2)
        ]
        flat.sunk = bool(eyes) and all(_walled(probe, eye, k, low, high) for eye in eyes)
        flat.edge_on = tuple(
            way
            for way in ((k - 1) % 3, (k + 1) % 3)
            if any(not probe.solid_along(eye, way, low[way], high[way]) for eye in eyes)
        )


def _runs(pieces: list[Round]) -> list[list[Round]]:
    """Pieces of one cylinder that touch along its axis, so two bores in a row stay two."""
    runs: list[list[Round]] = []
    for piece in sorted(pieces, key=lambda p: p.low):
        if runs and piece.low < max(p.high for p in runs[-1]) - 1e-6:
            runs[-1].append(piece)
        else:
            runs.append([piece])
    return runs
