"""Makes a shape longer or shorter without a program of its own: cut it at a plane and pull the halves apart.

It is right only where the shape goes straight through the plane, so it says no where a hole, a round or a slope lies in the
way, and names the places where a cut is clean.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from build123d import Compound, Face
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common, BRepAlgoAPI_Fuse
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane
from OCP.gp import gp_Pnt, gp_Trsf, gp_Vec
from OCP.ShapeUpgrade import ShapeUpgrade_UnifySameDomain
from OCP.TopoDS import TopoDS_Shape

from .bounds import bounds

#: mm: nearer than this to a plane counts as on it.
NEAR = 1e-3
#: mm a clean place to cut must be long.
LEAST = 0.5


class NoCleanCutError(Exception):
    """The plane goes through a hole, a round or a slope."""


def moved(shape: TopoDS_Shape, by: np.ndarray) -> TopoDS_Shape:
    way = gp_Trsf()
    way.SetTranslation(gp_Vec(*(float(v) for v in by)))
    return BRepBuilderAPI_Transform(shape, way, True).Shape()


def _goes_along(face: Face, axis: int) -> bool:
    """Does the face run straight along the axis, so that its section is the same all the way?"""
    surface = BRepAdaptor_Surface(face.wrapped)
    if surface.GetType() == GeomAbs_Plane:
        return abs((surface.Plane().Axis().Direction().Coord())[axis]) < 1e-6
    if surface.GetType() == GeomAbs_Cylinder:
        return abs(surface.Cylinder().Axis().Direction().Coord()[axis]) > 1 - 1e-9
    spots = [(u, v) for u in (0.1, 0.5, 0.9) for v in (0.1, 0.5, 0.9)]
    return all(abs(tuple(face.normal_at(u, v))[axis]) < 1e-6 for u, v in spots)


def clean(shape: TopoDS_Shape, axis: int) -> list[tuple[float, float]]:
    """Where along the axis the shape can be cut and lengthened: the stretches with nothing but straight walls."""
    low, high = bounds(shape)
    taken = []
    for face in Compound(shape).faces():
        if _goes_along(face, axis):
            continue
        one, other = bounds(face.wrapped)
        taken.append((one[axis], other[axis]))
    free, at = [], float(low[axis])
    for start, end in sorted(taken):
        if start - at > LEAST:
            free.append((at, float(start)))
        at = max(at, float(end))
    if high[axis] - at > LEAST:
        free.append((at, float(high[axis])))
    return free


def _half(shape: TopoDS_Shape, axis: int, start: float, end: float) -> TopoDS_Shape:
    low, high = bounds(shape)
    low, high = low - 10, high + 10
    low[axis], high[axis] = max(low[axis], start), min(high[axis], end)
    box = BRepPrimAPI_MakeBox(
        gp_Pnt(*(float(v) for v in low)), gp_Pnt(*(float(v) for v in high))
    ).Shape()
    return BRepAlgoAPI_Common(shape, box).Shape()


def _unit(axis: int) -> tuple[float, float, float]:
    return tuple(1.0 if k == axis else 0.0 for k in range(3))  # type: ignore[return-value]


def lengthened(shape: TopoDS_Shape, axis: int, at: float, by: float) -> TopoDS_Shape:
    """`shape` cut at `at` and `by` longer there. Its low side stays. Below 0 it gets shorter by what stands round the plane."""
    start, end = (at, at) if by > 0 else (at + by / 2, at - by / 2)
    free = clean(shape, axis)
    if not any(one - NEAR <= start and end <= other + NEAR for one, other in free):
        places = ", ".join(f"{a:.1f} to {b:.1f}" for a, b in free if b - a >= max(LEAST, -by))
        raise NoCleanCutError(places)
    if by < 0:
        return _joined(_half(shape, axis, -1e6, start), _half(shape, axis, end, 1e6), axis, by)
    low, high = next(one for one in free if one[0] - NEAR <= at <= one[1] + NEAR)
    # Straight walls are the same all the way, so the two halves can overlap by what is missing: one seam, and nothing to
    # fill. When the clean place is shorter than that, it doubles each time.
    made, left = shape, by
    while left > NEAR:
        step = min(left, high - low)
        made = _joined(
            _half(made, axis, -1e6, high), _half(made, axis, high - step, 1e6), axis, step
        )
        left, high = left - step, high + step
    return made


def _joined(low: TopoDS_Shape, high: TopoDS_Shape, axis: int, by: float) -> TopoDS_Shape:
    """The low half, and the high one moved by `by`, as one shape with no seam where they meet."""
    both = BRepAlgoAPI_Fuse(low, moved(high, np.array(_unit(axis)) * by)).Shape()
    whole = ShapeUpgrade_UnifySameDomain(both, True, True, False)
    whole.Build()
    solids = Compound(whole.Shape()).solids()
    return solids[0].wrapped if len(solids) == 1 else whole.Shape()


def pulled(
    shape: TopoDS_Shape, axis: int, at: float, by: float, keep: str
) -> tuple[str, Any, TopoDS_Shape | None]:
    """What a pull at a plane does to one shape: it stays, goes along, or is made longer. Gives which, how far it goes, and its new shape."""
    low, high = bounds(shape)
    before = {"low": 0.0, "middle": -by / 2, "high": -by}[keep]
    half = max(0.0, -by / 2)
    if high[axis] <= at - half + NEAR or low[axis] >= at + half - NEAR:
        far = before if high[axis] <= at - half + NEAR else before + by
        return ("stays" if abs(far) < 1e-9 else "moves"), np.array(_unit(axis)) * far, None
    made = moved(lengthened(shape, axis, at, by), np.array(_unit(axis)) * before)
    return "longer" if by > 0 else "shorter", None, made
