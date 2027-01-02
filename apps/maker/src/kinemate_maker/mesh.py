"""A shape as triangles and sharp edges, for the 3D view: plain numbers in base64, in the part's own frame and mm."""

from __future__ import annotations

import base64
from typing import Any

import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepLib import BRepLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.collections import (
    IndexedDataMap_TopoDS_Shape_List_TopoDS_Shape_TopTools_ShapeMapHasher as SidesByEdge,
)
from OCP.collections import IndexedMap_TopoDS_Shape_TopTools_ShapeMapHasher as Shapes
from OCP.GCPnts import GCPnts_TangentialDeflection
from OCP.GeomAbs import GeomAbs_Shape
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp, TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS, TopoDS_Edge, TopoDS_Face, TopoDS_Shape

TURN = 0.25


def _coarse(shape: TopoDS_Shape) -> float:
    from build123d import Compound

    return max(0.02, min(0.4, Compound(shape).bounding_box().diagonal / 1500))


def mesh_of(shape: TopoDS_Shape) -> dict[str, Any]:
    return packed(triangles(shape))


def triangles(shape: TopoDS_Shape) -> dict[str, np.ndarray]:
    fine = _coarse(shape)
    BRepMesh_IncrementalMesh(shape, fine, False, TURN, True)
    points: list[np.ndarray] = []
    normals: list[np.ndarray] = []
    index: list[np.ndarray] = []
    count = 0
    faces = TopExp_Explorer(shape, TopAbs_FACE)
    while faces.More():
        face = TopoDS.Face(faces.Current())
        faces.Next()
        where = TopLoc_Location()
        found = BRep_Tool.Triangulation_s(face, where)
        if found is None:
            continue
        found.ComputeNormals()
        move = where.Transformation()
        n = found.NbNodes()
        at = np.empty((n, 3))
        out = np.empty((n, 3))
        for i in range(n):
            p = found.Node(i + 1).Transformed(move)
            d = found.Normal(i + 1).Transformed(move)
            at[i] = p.X(), p.Y(), p.Z()
            out[i] = d.X(), d.Y(), d.Z()
        threes = (
            np.array(
                [found.Triangle(i + 1).Get() for i in range(found.NbTriangles())], dtype=np.int64
            )
            - 1
        )
        if face.Orientation() == TopAbs_REVERSED:
            threes = threes[:, ::-1]
            out = -out
        points.append(at)
        normals.append(out)
        index.append(threes + count)
        count += n
    return {
        "points": np.concatenate(points),
        "normals": np.concatenate(normals),
        "index": np.concatenate(index),
        "edges": _edges(shape, fine),
    }


def packed(mesh: dict[str, np.ndarray]) -> dict[str, Any]:
    """Plain numbers as they go in the file."""
    return {key: _packed(value, "<u4" if key == "index" else "<f4") for key, value in mesh.items()}


def joined(meshes: list[dict[str, np.ndarray]]) -> dict[str, np.ndarray]:
    counts = np.cumsum([0, *(len(one["points"]) for one in meshes)])
    return {
        key: np.concatenate(
            [
                one[key] + (at if key == "index" else 0)
                for one, at in zip(meshes, counts, strict=False)
            ]
        )
        for key in meshes[0]
    }


def _edges(shape: TopoDS_Shape, fine: float) -> np.ndarray:
    """Pairs of points along every sharp edge. Where two faces flow into each other there is no line."""
    BRepLib.EncodeRegularity_s(shape)
    between = SidesByEdge()
    TopExp.MapShapesAndAncestors_s(shape, TopAbs_EDGE, TopAbs_FACE, between)
    every = Shapes()
    TopExp.MapShapes_s(shape, TopAbs_EDGE, every)
    pairs: list[np.ndarray] = []
    for i in range(1, every.Extent() + 1):
        edge = TopoDS.Edge(every.FindKey(i))
        if BRep_Tool.Degenerated_s(edge):
            continue
        # Its first and its last only: to go through such a list takes 3 ms, and a gear has a thousand of them.
        beside = between.FindFromKey(edge)
        sides = [TopoDS.Face(beside.First()), TopoDS.Face(beside.Last())] if beside.Size() else []
        if beside.Size() == 2:
            one, other = sides
            if (
                one.IsSame(other)
                or BRep_Tool.Continuity_s(edge, one, other) != GeomAbs_Shape.GeomAbs_C0
            ):
                continue
        line = _along(edge, sides[0] if sides else None, fine)
        pairs.append(np.stack([line[:-1], line[1:]], axis=1).reshape(-1, 3))
    return np.concatenate(pairs) if pairs else np.empty((0, 3))


def _along(edge: TopoDS_Edge, side: TopoDS_Face | None, fine: float) -> np.ndarray:
    """Points along an edge: those the triangles beside it already have, or new ones where there are none."""
    where = TopLoc_Location()
    found = side and BRep_Tool.Triangulation_s(side, where)
    line = BRep_Tool.PolygonOnTriangulation_s(edge, found, where) if found else None
    if line:
        move = where.Transformation()
        points = [found.Node(line.Node(k + 1)).Transformed(move) for k in range(line.NbNodes())]
    else:
        walk = GCPnts_TangentialDeflection(BRepAdaptor_Curve(edge), TURN, fine)
        points = [walk.Value(k) for k in range(1, walk.NbPoints() + 1)]
    return np.array([(p.X(), p.Y(), p.Z()) for p in points])


def _packed(values: np.ndarray, kind: str) -> str:
    return base64.b64encode(values.astype(kind).tobytes()).decode("ascii")
