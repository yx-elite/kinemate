"""Read a STEP file back with OpenCascade, independently of how it was written."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import pytest
from kinemate_test_machines import cell, conveyor
from kinemate_test_machines.cad import new_document, quiet
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.Interface import Interface_Static
from OCP.OCP.collections import Sequence_TDF_Label
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label
from OCP.XCAFDoc import XCAFDoc_ColorTool, XCAFDoc_ColorType, XCAFDoc_DocumentTool
from OCP.XCAFPrs import XCAFPrs_DocumentExplorer, XCAFPrs_DocumentExplorerFlags_None

RGB = tuple[float, float, float]


@dataclass(frozen=True)
class Leaf:
    part: str
    color: RGB | None
    face_colors: tuple[RGB, ...]
    bbox: tuple[float, float, float, float, float, float]


@dataclass(frozen=True)
class Machine:
    root: str
    leaves: dict[str, Leaf]


def _name(label: TDF_Label) -> str:
    attribute = TDataStd_Name()
    label.FindAttribute(TDataStd_Name.GetID_s(), attribute)
    return attribute.Get().ToExtString()


def _rgb(color: Quantity_Color) -> RGB:
    r, g, b = color.Values(Quantity_TOC_sRGB)
    return (round(r, 3), round(g, 3), round(b, 3))


def read_machine(path: Path) -> Machine:
    quiet()
    doc = new_document()
    reader = STEPCAFControl_Reader()
    # The machines write some names the old way, in CP1252 (see `old_letters`), and the rest in
    # plain ASCII, which reads the same either way.
    Interface_Static.SetCVal_s("read.step.codepage", "CP1252")
    reader.SetColorMode(True)
    reader.SetNameMode(True)
    assert reader.ReadFile(str(path)) == 1, f"could not read {path}"
    assert reader.Transfer(doc)

    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    explorer = XCAFPrs_DocumentExplorer(doc, XCAFPrs_DocumentExplorerFlags_None)
    stack: list[str] = []
    root = ""
    leaves: dict[str, Leaf] = {}
    while explorer.More():
        node = explorer.Current()
        depth = explorer.CurrentDepth()
        del stack[depth:]
        stack.append(_name(node.Label))
        if depth == 0:
            root = stack[0]
        elif not node.IsAssembly:
            shape = shapes.GetShape_s(node.RefLabel).Moved(node.Location)
            bounds = Bnd_Box()
            BRepBndLib.Add_s(shape, bounds)
            low, high = bounds.CornerMin(), bounds.CornerMax()
            style = node.Style
            subs = Sequence_TDF_Label()
            shapes.GetSubShapes_s(node.RefLabel, subs)
            face_colors = []
            for sub in subs:
                color = Quantity_Color()
                if XCAFDoc_ColorTool.GetColor_s(sub, XCAFDoc_ColorType.XCAFDoc_ColorSurf, color):
                    face_colors.append(_rgb(color))
            leaves["/".join(stack[1:])] = Leaf(
                part=_name(node.RefLabel),
                color=_rgb(style.GetColorSurf()) if style.IsSetColorSurf() else None,
                face_colors=tuple(face_colors),
                bbox=tuple(
                    round(v, 1) for v in (low.X(), low.Y(), low.Z(), high.X(), high.Y(), high.Z())
                ),
            )
        explorer.Next()
    return Machine(root=root, leaves=leaves)


@pytest.fixture(scope="session")
def conveyor_files(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict]:
    step, truth = conveyor.write(tmp_path_factory.mktemp("conveyor"))
    return step, json.loads(truth.read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def machine(conveyor_files: tuple[Path, dict]) -> Machine:
    return read_machine(conveyor_files[0])


@pytest.fixture(scope="session")
def truth(conveyor_files: tuple[Path, dict]) -> dict:
    return conveyor_files[1]


@pytest.fixture(scope="session")
def cell_files(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict]:
    step, truth = cell.write(tmp_path_factory.mktemp("cell"))
    return step, json.loads(truth.read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def cell_machine(cell_files: tuple[Path, dict]) -> Machine:
    return read_machine(cell_files[0])


@pytest.fixture(scope="session")
def cell_truth(cell_files: tuple[Path, dict]) -> dict:
    return cell_files[1]
