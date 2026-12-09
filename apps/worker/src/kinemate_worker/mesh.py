"""Triangles for each different shape, made once. A browser can only draw triangles.

OpenCascade keeps the triangles inside each shape, so every copy of a part, the part list and the
3D web file all use the same ones.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence

from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopAbs import TopAbs_FACE
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS, TopoDS_Compound, TopoDS_Shape

# Every triangle lies within this many mm of the real surface, as in the first prototype.
DEFLECTION = 0.6
# A curve is also split where it turns by more than this, in radians, so small holes stay round.
ANGLE = 0.5
# Shapes are meshed in this many batches. Each batch uses every core, and the count goes up after
# each one.
BATCHES = 20


def mesh_shapes(shapes: Sequence[TopoDS_Shape], on_count: Callable[[int, int], None]) -> None:
    """Makes the triangles of every shape. `on_count` hears how many shapes are done. A part with
    no shape at all has nothing to mesh, and OpenCascade crashes on it, so it is passed over."""
    shapes = [shape for shape in shapes if not shape.IsNull()]
    size = max(1, -(-len(shapes) // BATCHES))
    for start in range(0, len(shapes), size):
        batch = TopoDS_Compound()
        builder = BRep_Builder()
        builder.MakeCompound(batch)
        for shape in shapes[start : start + size]:
            builder.Add(batch, shape)
        BRepMesh_IncrementalMesh(batch, DEFLECTION, False, ANGLE, True)
        on_count(min(start + size, len(shapes)), len(shapes))


def triangle_count(shape: TopoDS_Shape) -> int:
    """How many triangles the shape has, once meshed."""
    count = 0
    faces = TopExp_Explorer(shape, TopAbs_FACE)
    while faces.More():
        triangles = BRep_Tool.Triangulation_s(TopoDS.Face(faces.Current()), TopLoc_Location())
        count += triangles.NbTriangles() if triangles is not None else 0
        faces.Next()
    return count
