"""Makes a round wall of a given shape wider or narrower: a bore, a stud, or a round product. Broken edges at its ends keep their size.

The wall with its broken edges is one line turned about the axis. The new wall is the same line, farther out or in, and the
ring between the two is cut away or added. It says no where that is not so simple.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from build123d import Compound
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakePolygon
from OCP.BRepPrimAPI import BRepPrimAPI_MakeRevol
from OCP.GeomAbs import GeomAbs_Circle, GeomAbs_Cone, GeomAbs_Cylinder, GeomAbs_Torus
from OCP.gp import gp_Ax1, gp_Dir, gp_Pnt
from OCP.ShapeUpgrade import ShapeUpgrade_UnifySameDomain
from OCP.TopAbs import TopAbs_REVERSED
from OCP.TopoDS import TopoDS_Shape

from .bounds import bounds

#: mm: nearer than this is the same.
NEAR = 0.01
#: mm: the ring reaches this far over the old wall. One that only touches it can leave slivers of it behind.
OVER = 0.05
#: mm: a cone up to this long is a broken edge, and a longer one a shape of its own.
EDGE = 5.0


class NoRoundError(Exception):
    """There is no such wall, or it can't be made another size this way."""


@dataclass
class Wall:
    """A round wall about an axis through `foot`, from `low` to `high` along it. `turn` is how much of a whole round is there, in radians."""

    foot: np.ndarray
    inside: bool
    low: float = math.inf
    high: float = -math.inf
    area: float = 0.0
    turn: float = 0.0
    line: list[tuple[float, float]] = field(default_factory=list)


def walls(shape: TopoDS_Shape, axis: int, d: float | None = None) -> dict[tuple, Wall]:
    """The round walls along `axis`, or only those of the diameter `d`, by diameter, place and side."""
    found: dict[tuple, Wall] = {}
    for face in Compound(shape).faces():
        surface = BRepAdaptor_Surface(face.wrapped)
        if surface.GetType() != GeomAbs_Cylinder:
            continue
        cylinder = surface.Cylinder()
        size = 2 * cylinder.Radius()
        along = abs(cylinder.Axis().Direction().Coord()[axis]) > 1 - 1e-7
        if not along or (d is not None and abs(size - d) > NEAR):
            continue
        foot = np.array(cylinder.Location().Coord())
        foot[axis] = 0.0
        # A cylinder drawn left-handed has its outside turned in.
        inside = (face.wrapped.Orientation() == TopAbs_REVERSED) == cylinder.Position().Direct()
        key = (round(size, 2), *(foot.round(2) + 0.0).tolist(), inside)
        wall = found.setdefault(key, Wall(foot, inside))
        low, high = bounds(face.wrapped)
        wall.low, wall.high = min(wall.low, low[axis]), max(wall.high, high[axis])
        wall.turn += surface.LastUParameter() - surface.FirstUParameter()
        wall.area += face.area
    return found


def resized(shape: TopoDS_Shape, axis: int, d: float, to: float) -> TopoDS_Shape:
    """`shape` with every round wall of the diameter `d` along `axis` made `to` wide."""
    found = [wall for wall in walls(shape, axis, d).values() if wall.turn > math.tau * 0.75]
    if not found:
        sizes = {key[0] for key, wall in walls(shape, axis).items() if wall.turn > math.tau * 0.75}
        known = (
            f"It has {', '.join(f'{size:g}' for size in sorted(sizes))}" if sizes else "It has none"
        )
        raise NoRoundError(f"no round wall of diameter {d:g} along that axis. {known}")
    out = (to - d) / 2
    for wall in found:
        adds = wall.inside == (out < 0)
        whole = math.pi * d * (wall.high - wall.low)
        if adds and abs(wall.area - whole) > 1e-3 * whole:
            raise NoRoundError("something crosses that round wall, and new material would close it")
        ring = _ring(_line(shape, axis, wall, d / 2), out, axis, wall.foot)
        work = BRepAlgoAPI_Fuse(shape, ring) if adds else BRepAlgoAPI_Cut(shape, ring)
        whole_again = ShapeUpgrade_UnifySameDomain(work.Shape(), True, True, False)
        whole_again.Build()
        solids = Compound(whole_again.Shape()).solids()
        if len(solids) != 1:
            raise NoRoundError("the part would fall into pieces, or nothing of it would be left")
        shape = solids[0].wrapped
    feet = [wall.foot for wall in found]
    if any(
        np.abs(old.foot - foot).max() < NEAR
        for old in walls(shape, axis, d).values()
        for foot in feet
    ):
        raise NoRoundError("a piece of the old wall would be left")
    left = [one for one in walls(shape, axis, to).values() if one.turn > math.tau * 0.75]
    if len(left) < len(found):
        raise NoRoundError("the new wall runs into another face of the part")
    return shape


def _line(shape: TopoDS_Shape, axis: int, wall: Wall, r: float) -> list[tuple[float, float]]:
    """The wall and the broken edges at its ends, as places along the axis with the radius there."""
    line = [(float(wall.low), r), (float(wall.high), r)]
    for face in Compound(shape).faces():
        kind = BRepAdaptor_Surface(face.wrapped).GetType()
        if kind not in (GeomAbs_Cone, GeomAbs_Torus):
            continue
        rims = []
        for edge in face.edges():
            curve = BRepAdaptor_Curve(edge.wrapped)
            if curve.GetType() != GeomAbs_Circle:
                continue
            middle = np.array(curve.Circle().Location().Coord())
            at, middle[axis] = float(middle[axis]), 0.0
            if np.abs(middle - wall.foot).max() < NEAR:
                rims.append((at, curve.Circle().Radius()))
        for end in (0, -1):
            here = [
                rim for rim in rims if abs(rim[0] - line[end][0]) < NEAR and abs(rim[1] - r) < NEAR
            ]
            others = [rim for rim in rims if abs(rim[0] - line[end][0]) > NEAR]
            if not here or not others or line[end][1] != r:
                continue
            if kind == GeomAbs_Torus:
                raise NoRoundError("the edge of that round wall is rounded off")
            if abs(others[0][0] - here[0][0]) < EDGE:
                line.insert(0 if end == 0 else len(line), others[0])
    return line


def _ring(line: list[tuple[float, float]], out: float, axis: int, foot: np.ndarray) -> TopoDS_Shape:
    """What lies between the wall and the same wall `out` farther out, turned about the axis."""
    if min(r for _, r in line) + min(0, out) < NEAR:
        raise NoRoundError("nothing would be left of that round wall")
    beside = (axis + 1) % 3
    over = math.copysign(OVER, out)
    corners = [*((at, r - over) for at, r in line), *((at, r + out) for at, r in reversed(line))]
    polygon = BRepBuilderAPI_MakePolygon()
    for at, r in corners:
        spot = foot.copy()
        spot[axis], spot[beside] = at, spot[beside] + r
        polygon.Add(gp_Pnt(*(float(v) for v in spot)))
    polygon.Close()
    way = [0.0, 0.0, 0.0]
    way[axis] = 1.0
    about = gp_Ax1(gp_Pnt(*(float(v) for v in foot)), gp_Dir(*way))
    return BRepPrimAPI_MakeRevol(BRepBuilderAPI_MakeFace(polygon.Wire()).Face(), about).Shape()
