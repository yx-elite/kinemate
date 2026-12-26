"""The part list: every placed part that has a solid shape, and each different shape measured once.

This is parts.json (`PartsFile` in packages/schema). All lengths are in mm, whatever unit the STEP
file uses, because OpenCascade turns every file into mm as it reads it.

Processing measures each shape from its triangles, made once for the 3D web file. That takes a
fortieth of the time of the exact measure, and lands within about 1 % of it (2.4 % at worst on the
conveyor sample). Two exports of a shape give the same triangles, so two files can be compared too
(see docs/geometry.md). `kinemate-find-module` makes no triangles, so it measures exactly.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass, replace
from typing import Any

import numpy as np
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.Quantity import Quantity_TOC_sRGB
from OCP.TDocStd import TDocStd_Document
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS_Shape
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.XCAFPrs import XCAFPrs_Style

from .fasteners import fastener
from .mesh import triangle_count
from .step_doc import TreeNode, label_name, walk
from .tree_paths import UNNAMED

# A shape with less volume than this, in mm³, is a surface or a sketch.
NO_VOLUME = 1e-6
# Counts go to the helper at most this often, in seconds, so a big file never floods it.
COUNT_EVERY = 0.2


@dataclass(frozen=True)
class Measured:
    """One shape, in its own coordinates, in mm."""

    volume: float
    area: float
    # How the volume spreads around its three main axes, smallest first.
    moments: tuple[float, float, float]
    center: np.ndarray
    box: tuple[np.ndarray, np.ndarray]
    # 0 when measured exactly, without triangles.
    triangles: int


def measure(shape: TopoDS_Shape, exact: bool) -> Measured | None:
    """The shape's volume, area, moments, centre and box. None when it has no volume. Exact, or
    from the triangles `mesh_shapes` made."""
    volume = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, volume, False, False, not exact)
    # A solid turned inside out, as some programs write one, measures below zero. It is still solid.
    mass = abs(volume.Mass())
    if mass <= NO_VOLUME:
        return None
    surface = GProp_GProps()
    BRepGProp.SurfaceProperties_s(shape, surface, False, not exact)
    moments = volume.PrincipalProperties().Moments()
    center = volume.CentreOfMass()
    # From the exact surfaces' control points: it can be a few mm too big on a curved part, and
    # takes a hundredth of the time of the tightest box.
    box = Bnd_Box()
    BRepBndLib.Add_s(shape, box, False)
    low, high = box.CornerMin(), box.CornerMax()
    return Measured(
        mass,
        surface.Mass(),
        tuple(sorted(abs(moment) for moment in moments)),
        np.array([center.X(), center.Y(), center.Z()]),
        (np.array([low.X(), low.Y(), low.Z()]), np.array([high.X(), high.Y(), high.Z()])),
        0 if exact else triangle_count(shape),
    )


@dataclass(frozen=True)
class Designs:
    """Every placed part of a document, and its different shapes. Copies of one part point to one
    shape label, by its tag: each shape is measured and meshed once, at its first copy."""

    # Held so the document lives as long as its labels: OpenCascade frees them with it.
    doc: TDocStd_Document
    placed: list[TreeNode]
    first: dict[int, TreeNode]
    shapes: dict[int, TopoDS_Shape]
    # Each placed part's path in `doc`, and the path it has in the part list.
    names: dict[str, str]


def designs(doc: TDocStd_Document, only: dict[str, str] | None = None) -> Designs:
    """The placed parts of `doc` and their shapes. With `only`, just the parts it names, each
    renamed to the path it gives: a piece's parts, by their paths in the whole file."""
    shape_tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    nodes = [node for node in walk(doc) if not node.is_assembly]
    names = only if only is not None else {node.path: node.path for node in nodes}
    placed = [replace(node, path=names[node.path]) for node in nodes if node.path in names]
    first: dict[int, TreeNode] = {}
    for node in placed:
        first.setdefault(node.node.RefLabel.Tag(), node)
    shapes = {key: shape_tool.GetShape_s(node.node.RefLabel) for key, node in first.items()}
    return Designs(doc, placed, first, shapes, names)


def part_list(
    found: Designs, on_count: Callable[[int, int], None], *, exact: bool
) -> dict[str, Any]:
    """The part list, as parts.json holds it without its first fields. `on_count` hears how many
    of the different shapes are measured."""
    measured: dict[int, Measured | None] = {}
    shapes: dict[str, dict[str, Any]] = {}
    said = 0.0
    for done, (key, first) in enumerate(found.first.items(), start=1):
        shape = found.shapes[key]
        measured[key] = None if shape.IsNull() else measure(shape, exact)
        if measured[key] is not None:
            name = label_name(first.node.RefLabel)
            if not name and first.parent is None:
                name = UNNAMED
            low, high = measured[key].box
            shapes[_key(key)] = {
                **_shape(name, measured[key], first.node.Style),
                "fastener": fastener(name, shape, float((high - low).max())),
            }
        if time.monotonic() - said >= COUNT_EVERY or done == len(found.first):
            on_count(done, len(found.first))
            said = time.monotonic()

    parts: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []
    for node in found.placed:
        key = node.node.RefLabel.Tag()
        measures = measured[key]
        if measures is None:
            no_shape = found.shapes[key].IsNull()
            skipped.append({"path": node.path, "why": "no-shape" if no_shape else "no-volume"})
        else:
            parts.append(_part(node.path, _key(key), measures, node.node.Location))
    return {"units": "mm", "shapes": shapes, "parts": parts, "skipped": skipped}


def _key(tag: int) -> str:
    return f"s{tag}"


def _shape(name: str, found: Measured, style: XCAFPrs_Style) -> dict[str, Any]:
    colour = None
    if style.IsSetColorSurf():
        colour = [round(value, 4) for value in style.GetColorSurf().Values(Quantity_TOC_sRGB)]
    return {
        "name": name,
        "volume": found.volume,
        "area": found.area,
        "moments": list(found.moments),
        "box": [found.box[0].tolist(), found.box[1].tolist()],
        "triangles": found.triangles,
        "colour": colour,
    }


def _part(path: str, shape: str, found: Measured, location: TopLoc_Location) -> dict[str, Any]:
    matrix = _matrix(location)
    low, high = found.box
    corners = np.array(
        [
            [x, y, z, 1.0]
            for x in (low[0], high[0])
            for y in (low[1], high[1])
            for z in (low[2], high[2])
        ]
    )
    world = (matrix @ corners.T).T[:, :3]
    return {
        "path": path,
        "shape": shape,
        # Column by column, as glTF and three.js keep a matrix.
        "transform": matrix.T.reshape(16).tolist(),
        "box": [world.min(axis=0).tolist(), world.max(axis=0).tolist()],
        "center": (matrix @ np.append(found.center, 1.0))[:3].tolist(),
    }


def _matrix(location: TopLoc_Location) -> np.ndarray:
    """Where a copy sits, as a 4 by 4 matrix, in mm."""
    transform = location.Transformation()
    rows = [[transform.Value(row, col) for col in range(1, 5)] for row in range(1, 4)]
    return np.array([*rows, [0.0, 0.0, 0.0, 1.0]])
