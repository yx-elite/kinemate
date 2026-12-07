"""Read every part of a STEP file, with a fingerprint of its shape and where it sits."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.Message import Message, Message_Gravity
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.XCAFPrs import XCAFPrs_DocumentExplorer, XCAFPrs_DocumentExplorerFlags_None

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
    doc = _read(path)
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    measured: dict[int, tuple[Fingerprint, np.ndarray] | None] = {}
    parts: list[Part] = []
    skipped: list[str] = []
    stack: list[str] = []
    # How often each path was seen. The finder keys parts by path, so each must be unique, even
    # when one assembly holds two parts of the same name.
    seen: dict[str, int] = {}
    explorer = XCAFPrs_DocumentExplorer(doc, XCAFPrs_DocumentExplorerFlags_None)
    while explorer.More():
        node = explorer.Current()
        del stack[explorer.CurrentDepth() :]
        stack.append(_name(node.Label))
        if not node.IsAssembly:
            tree_path = "/".join(stack)
            seen[tree_path] = seen.get(tree_path, 0) + 1
            if seen[tree_path] > 1:
                tree_path += f" #{seen[tree_path]}"
            # Each shape is measured once, however many copies the tree places.
            key = node.RefLabel.Tag()
            if key not in measured:
                measured[key] = _measure(shapes.GetShape_s(node.RefLabel))
            if measured[key] is None:
                skipped.append(tree_path)
            else:
                fingerprint, local_center = measured[key]
                parts.append(
                    Part(
                        tree_path,
                        _name(node.RefLabel),
                        fingerprint,
                        _place(local_center, node.Location),
                    )
                )
        explorer.Next()
    return StepParts(parts, skipped)


def _read(path: Path) -> TDocStd_Document:
    for printer in Message.DefaultMessenger_s().Printers():
        printer.SetTraceLevel(Message_Gravity.Message_Fail)
    doc = TDocStd_Document(TCollection_ExtendedString("MDTV-XCAF"))
    XCAFApp_Application.GetApplication_s().InitDocument(doc)
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    if reader.ReadFile(str(path)) != 1 or not reader.Transfer(doc):
        raise ValueError(f"could not read the STEP file {path}")
    return doc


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


def _name(label: TDF_Label) -> str:
    attribute = TDataStd_Name()
    if not label.FindAttribute(TDataStd_Name.GetID_s(), attribute):
        return ""
    return attribute.Get().ToExtString()
