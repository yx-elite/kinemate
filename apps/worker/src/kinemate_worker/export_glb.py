"""The raw 3D web file (GLB): every part's triangles, as OpenCascade's glTF writer makes them.

The writer keeps the document's tree: one node per sub-assembly and part, in the same order as
`walk`, and the faces of each part merged into one piece per colour. It names nodes by the STEP's
names, which repeat, so each placed part also gets `extras.part`, its path in the tree. A part
built from unnamed copies draws them as nodes below it. The pack step in packages/geometry
compresses the file and shares repeated parts.

The writer also writes loose edges and points, such as sketch curves and reference circles, as
lines and points. They are not parts, so they are left out: the file holds triangles only.

Lengths are in metres, as glTF wants, and the axes are as in the CAD file.
"""

from __future__ import annotations

import json
import os
import struct
import tempfile
from pathlib import Path

from OCP.Message import Message_ProgressRange
from OCP.OCP.collections import IndexedDataMap_TCollection_AsciiString_TCollection_AsciiString
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.RWGltf import RWGltf_CafWriter, RWGltf_WriterTrsfFormat_Mat4
from OCP.RWMesh import RWMesh_CoordinateSystem_glTF, RWMesh_NameFormat_Instance
from OCP.TCollection import TCollection_AsciiString
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFPrs import XCAFPrs_Style

from .step_doc import label_name, walk

# OpenCascade reads every STEP file in mm.
METRES_PER_MM = 0.001
_JSON = 0x4E4F534A
# glTF's number for a piece drawn as triangles. Lines are 1 and points 0.
_TRIANGLES = 4
# A part with no colour in the STEP file shows in a cool light grey, as CAD programs show it,
# instead of the writer's white.
NO_COLOUR = (0.6, 0.61, 0.63)


def write_raw_glb(doc: TDocStd_Document, paths: dict[str, str], out: Path) -> None:
    """Writes the GLB of a meshed document to `out`. Only the parts named in `paths`, the ones
    with a solid shape, get a path: the one `paths` gives for their path in `doc`."""
    writer = RWGltf_CafWriter(TCollection_AsciiString(str(out)), True)
    units = writer.ChangeCoordinateSystemConverter()
    units.SetInputLengthUnit(METRES_PER_MM)
    units.SetOutputLengthUnit(1.0)
    # The same system on both sides, so the axes stay as in the CAD file.
    units.SetInputCoordinateSystem(RWMesh_CoordinateSystem_glTF)
    units.SetOutputCoordinateSystem(RWMesh_CoordinateSystem_glTF)
    writer.SetMergeFaces(True)
    writer.SetParallel(True)
    writer.SetTransformationFormat(RWGltf_WriterTrsfFormat_Mat4)
    writer.SetNodeNameFormat(RWMesh_NameFormat_Instance)
    plain = XCAFPrs_Style()
    plain.SetColorSurf(Quantity_Color(*NO_COLOUR, Quantity_TOC_sRGB))
    writer.SetDefaultStyle(plain)
    info = IndexedDataMap_TCollection_AsciiString_TCollection_AsciiString()
    try:
        written = writer.Perform(doc, info, Message_ProgressRange())
    except Exception:
        _check_room(out)
        raise
    if not written:
        _check_room(out)
        raise RuntimeError(f"OpenCascade could not write {out}")

    glb = out.read_bytes()
    gltf, rest = _split(glb)
    _triangles_only(gltf)
    nodes = gltf["nodes"]
    for node in walk(doc):
        # The writer walks the document as `walk` does. If that ever changes, stop here rather
        # than give parts the wrong paths.
        if node.index >= len(nodes) or nodes[node.index].get("name", "") != label_name(
            node.node.Label
        ):
            raise RuntimeError("The glTF writer wrote its nodes in another order than walk().")
        if not node.is_assembly and node.path in paths:
            nodes[node.index]["extras"] = {"part": paths[node.path]}
    _write(out, gltf, rest)


def _check_room(out: Path) -> None:
    """Fails as Python does on a full disk when there is no room beside `out`: OpenCascade doesn't
    say why it couldn't write."""
    with tempfile.TemporaryFile(dir=out.parent) as file:
        file.write(bytes(1 << 20))
        file.flush()
        os.fsync(file.fileno())


def _triangles_only(gltf: dict) -> None:
    """Leaves out every piece of a mesh that isn't triangles, and every mesh with nothing left. The
    data they used stays in the file, unused, and the pack step drops it."""
    kept: dict[int, int] = {}
    meshes = []
    for at, mesh in enumerate(gltf.get("meshes", [])):
        mesh["primitives"] = [
            piece for piece in mesh["primitives"] if piece.get("mode", _TRIANGLES) == _TRIANGLES
        ]
        if mesh["primitives"]:
            kept[at] = len(meshes)
            meshes.append(mesh)
    gltf["meshes"] = meshes
    for node in gltf["nodes"]:
        if "mesh" not in node:
            continue
        if node["mesh"] in kept:
            node["mesh"] = kept[node["mesh"]]
        else:
            del node["mesh"]


def _split(glb: bytes) -> tuple[dict, memoryview]:
    """The JSON part of a GLB, and every chunk after it, as a view into `glb`, not a copy."""
    length, kind = struct.unpack_from("<II", glb, 12)
    if kind != _JSON:
        raise RuntimeError("The GLB does not start with its JSON.")
    return json.loads(glb[20 : 20 + length]), memoryview(glb)[20 + length :]


def _write(out: Path, gltf: dict, rest: memoryview) -> None:
    """Writes the GLB of `gltf` and the chunks `rest` piece by piece, so the triangles, most of the
    file, are never copied in memory."""
    text = json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    with out.open("wb") as file:
        file.write(struct.pack("<III", 0x46546C67, 2, 20 + len(text) + len(rest)))
        file.write(struct.pack("<II", len(text), _JSON))
        file.write(text)
        file.write(rest)
