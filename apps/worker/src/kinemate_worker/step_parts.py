"""Read every part of a STEP file, with a fingerprint of its shape and where it sits."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.XCAFDoc import XCAFDoc_DocumentTool

from .step_doc import label_name, read_step, walk

# Two exports never write a shape to the last digit, so fingerprints match within this share.
TOLERANCE = 0.005


@dataclass(frozen=True)
class Fingerprint:
    """The same for a part wherever it sits, turned or mirrored. Exact shape, in mm."""

    volume: float
    area: float
    # How the volume spreads around its three main axes, smallest first.
    moments: tuple[float, float, float]

    def matches(self, other: Fingerprint) -> bool:
        pairs = [(self.volume, other.volume), (self.area, other.area)]
        pairs += zip(self.moments, other.moments, strict=True)
        return all(abs(a - b) <= TOLERANCE * max(abs(a), abs(b)) for a, b in pairs)


@dataclass(frozen=True)
class Part:
    """One placed copy of a part. `path` is its place in the tree, unique within one file, and
    `center` its centre of volume."""

    path: str
    name: str
    fingerprint: Fingerprint
    center: np.ndarray


@dataclass(frozen=True)
class StepParts:
    parts: list[Part]
    # Parts with no volume, such as surfaces or sketches. They can't be fingerprinted.
    skipped: list[str]


def read_parts(path: Path) -> StepParts:
    doc = read_step(path)
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    measured: dict[int, tuple[Fingerprint, np.ndarray] | None] = {}
    parts: list[Part] = []
    skipped: list[str] = []
    for placed in walk(doc):
        node = placed.node
        if placed.is_assembly:
            continue
        # Each shape is measured once, however many copies the tree places.
        key = node.RefLabel.Tag()
        if key not in measured:
            measured[key] = _measure(shapes.GetShape_s(node.RefLabel))
        if measured[key] is None:
            skipped.append(placed.path)
        else:
            fingerprint, local_center = measured[key]
            center = _place(local_center, node.Location)
            parts.append(Part(placed.path, label_name(node.RefLabel), fingerprint, center))
    return StepParts(parts, skipped)


def _measure(shape) -> tuple[Fingerprint, np.ndarray] | None:
    volume = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, volume)
    if volume.Mass() <= 1e-6:
        return None
    surface = GProp_GProps()
    BRepGProp.SurfaceProperties_s(shape, surface)
    moments = volume.PrincipalProperties().Moments()
    center = volume.CentreOfMass()
    fingerprint = Fingerprint(volume.Mass(), surface.Mass(), tuple(sorted(moments)))
    return fingerprint, np.array([center.X(), center.Y(), center.Z()])


def _place(local: np.ndarray, location) -> np.ndarray:
    transform = location.Transformation()
    matrix = np.array([[transform.Value(row, col) for col in range(1, 5)] for row in range(1, 4)])
    return matrix[:, :3] @ local + matrix[:, 3]
