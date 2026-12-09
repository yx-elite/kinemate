"""The part list: every placed part that has a solid shape, and each different shape measured once.

This is parts.json (`PartsFile` in packages/schema). All lengths are in mm, whatever unit the STEP
file uses, because OpenCascade turns every file into mm as it reads it.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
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

from .step_doc import TreeNode, label_name, walk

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


def measure(shape: TopoDS_Shape) -> Measured | None:
    """The shape's exact volume, area, moments, centre and box. None when it has no volume."""
    volume = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, volume)
    # A solid turned inside out, as some programs write one, measures below zero. It is still solid.
    mass = abs(volume.Mass())
    if mass <= NO_VOLUME:
        return None
    surface = GProp_GProps()
    BRepGProp.SurfaceProperties_s(shape, surface)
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
    )


def part_list(doc: TDocStd_Document, on_count: Callable[[int, int], None]) -> dict[str, Any]:
    """The part list of a document, as parts.json holds it without its first fields. `on_count`
    hears how many of the different shapes are measured."""
    shape_tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    placed = [node for node in walk(doc) if not node.is_assembly]
    # Copies of one part point to one shape label: each is measured once, at its first copy.
    designs: dict[int, TreeNode] = {}
    for node in placed:
        designs.setdefault(node.node.RefLabel.Tag(), node)
    measured: dict[int, Measured | None] = {}
    shapes: dict[str, dict[str, Any]] = {}
    said = 0.0
    for done, (key, first) in enumerate(designs.items(), start=1):
        shape = shape_tool.GetShape_s(first.node.RefLabel)
        measured[key] = None if shape.IsNull() else measure(shape)
        if measured[key] is not None:
            shapes[_key(key)] = _shape(
                label_name(first.node.RefLabel), measured[key], first.node.Style
            )
        if time.monotonic() - said >= COUNT_EVERY or done == len(designs):
            on_count(done, len(designs))
            said = time.monotonic()

    parts: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []
    for node in placed:
        key = node.node.RefLabel.Tag()
        found = measured[key]
        if found is None:
            no_shape = shape_tool.GetShape_s(node.node.RefLabel).IsNull()
            skipped.append({"path": node.path, "why": "no-shape" if no_shape else "no-volume"})
        else:
            parts.append(_part(node.path, _key(key), found, node.node.Location))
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
        # Made with the 3D file, in a later step.
        "triangles": 0,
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
