"""Small helpers over OpenCascade for building assemblies and writing STEP files."""

from __future__ import annotations

import math
import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path

from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Builder
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakePolygon
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakeCylinder, BRepPrimAPI_MakePrism
from OCP.gp import gp_Ax1, gp_Ax2, gp_Dir, gp_Pnt, gp_Trsf, gp_Vec
from OCP.Interface import Interface_Static
from OCP.Message import Message, Message_Gravity
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Writer
from OCP.STEPControl import STEPControl_AsIs
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_FACE
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS, TopoDS_Compound, TopoDS_Shape
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDoc import XCAFDoc_ColorType, XCAFDoc_DocumentTool

RGB = tuple[float, float, float]

AXES = {"X": gp_Dir(1, 0, 0), "Y": gp_Dir(0, 1, 0), "Z": gp_Dir(0, 0, 1)}

# A fixed date in the header, so it never changes between builds. The bytes still can:
# OpenCascade writes the colour list in a different order each run. The content is the same.
FIXED_TIMESTAMP = "2026-01-01T00:00:00"
# The design program a header names. Kinemate picks the up axis from it: most machines here are
# drawn with Y up, as Autodesk Inventor draws, and a program it doesn't know means Z up.
Y_UP_PROGRAM = "Kinemate test machines, Y up like Autodesk Inventor"
Z_UP_PROGRAM = "Kinemate test machines, Z up"


def quiet() -> None:
    """Stop OpenCascade printing transfer statistics to the terminal."""
    for printer in Message.DefaultMessenger_s().Printers():
        printer.SetTraceLevel(Message_Gravity.Message_Fail)


def new_document() -> TDocStd_Document:
    """An empty XCAF document, the kind that holds names and colours."""
    doc = TDocStd_Document(TCollection_ExtendedString("MDTV-XCAF"))
    XCAFApp_Application.GetApplication_s().InitDocument(doc)
    return doc


def box(x0: float, y0: float, z0: float, dx: float, dy: float, dz: float) -> TopoDS_Shape:
    return BRepPrimAPI_MakeBox(gp_Pnt(x0, y0, z0), dx, dy, dz).Shape()


def cylinder(x: float, y: float, z: float, axis: str, radius: float, length: float) -> TopoDS_Shape:
    """A cylinder starting at (x, y, z) and running `length` along +axis."""
    return BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x, y, z), AXES[axis]), radius, length).Shape()


def prism_xz(points: list[tuple[float, float]], y: float, height: float) -> TopoDS_Shape:
    """A flat outline in the XZ plane at height y, extruded `height` up along +Y."""
    polygon = BRepBuilderAPI_MakePolygon()
    for x, z in points:
        polygon.Add(gp_Pnt(x, y, z))
    polygon.Close()
    face = BRepBuilderAPI_MakeFace(polygon.Wire()).Face()
    return BRepPrimAPI_MakePrism(face, gp_Vec(0, height, 0)).Shape()


def cut(shape: TopoDS_Shape, *tools: TopoDS_Shape) -> TopoDS_Shape:
    for tool in tools:
        shape = BRepAlgoAPI_Cut(shape, tool).Shape()
    return shape


def compound(*shapes: TopoDS_Shape) -> TopoDS_Shape:
    builder = BRep_Builder()
    result = TopoDS_Compound()
    builder.MakeCompound(result)
    for shape in shapes:
        builder.Add(result, shape)
    return result


def top_face(shape: TopoDS_Shape) -> TopoDS_Shape:
    """The face with the highest Y, for colouring a cover."""
    best, best_y = None, float("-inf")
    explorer = TopExp_Explorer(shape, TopAbs_FACE)
    while explorer.More():
        face = TopoDS.Face(explorer.Current())
        bounds = Bnd_Box()
        BRepBndLib.Add_s(face, bounds)
        y_min, y_max = bounds.CornerMin().Y(), bounds.CornerMax().Y()
        if y_max - y_min < 1e-6 and y_max > best_y:
            best, best_y = face, y_max
        explorer.Next()
    if best is None:
        raise ValueError("shape has no flat top face")
    return best


def part_name(path: str) -> str:
    """The part a path such as `Frame (SUB):1/Leg 870:3` places: `Leg 870`."""
    return path.rsplit("/", 1)[-1].rsplit(":", 1)[0]


def paths_under(paths: list[str], prefix: str, *names: str) -> list[str]:
    """The paths that start with `prefix`. With `names`, only the ones that place these parts."""
    return [p for p in paths if p.startswith(prefix) and (not names or part_name(p) in names)]


def placement(
    x: float = 0, y: float = 0, z: float = 0, rotate_y_deg: float = 0, rotate_z_deg: float = 0
) -> TopLoc_Location:
    """Rotate about the Y axis, then about the Z axis, both through the origin, then move."""
    rotation = gp_Trsf()
    for axis, degrees in (("Z", rotate_z_deg), ("Y", rotate_y_deg)):
        if degrees:
            turn = gp_Trsf()
            turn.SetRotation(gp_Ax1(gp_Pnt(0, 0, 0), AXES[axis]), math.radians(degrees))
            rotation.Multiply(turn)
    move = gp_Trsf()
    move.SetTranslation(gp_Vec(x, y, z))
    return TopLoc_Location(move.Multiplied(rotation))


@dataclass
class Assembly:
    """An XCAF document: parts and sub-assemblies with names, colours and instances."""

    doc: TDocStd_Document = field(init=False)

    def __post_init__(self) -> None:
        self.doc = new_document()
        self.shapes = XCAFDoc_DocumentTool.ShapeTool_s(self.doc.Main())
        self.colors = XCAFDoc_DocumentTool.ColorTool_s(self.doc.Main())
        self._counts: dict[tuple[int, str], int] = {}
        self._children: dict[int, list[tuple[str, TDF_Label]]] = {}
        # Names outside ASCII, by the stand-in name the document holds until the file is written.
        self._wide_names: dict[str, str] = {}
        # The stand-ins of names written the old way: raw Windows Western (CP1252) bytes.
        self._old_names: set[str] = set()

    def part(
        self,
        name: str,
        shape: TopoDS_Shape,
        color: RGB | None,
        faces: Sequence[tuple[TopoDS_Shape, RGB]] = (),
        old_letters: bool = False,
    ) -> TDF_Label:
        """A part. Each of `faces`, a face or a solid of it, has a colour of its own, and with no
        `color` only those do. With `old_letters`, its name is written the way old European design
        programs write it: one raw Windows Western (CP1252) byte per letter, instead of a STEP
        code."""
        label = self.shapes.AddShape(shape, False)
        self._name(label, name, old_letters)
        if color is not None:
            self._color(label, color)
        for face, face_color in faces:
            sub = self.shapes.AddSubShape(label, face)
            self._color(sub, face_color)
        return label

    def group(self, name: str) -> TDF_Label:
        label = self.shapes.NewShape()
        self._name(label, name)
        return label

    def add(self, parent: TDF_Label, child: TDF_Label, location: TopLoc_Location) -> str:
        """Place one instance of `child` in `parent`, named Inventor style: `Name:n`."""
        stand_in = _get_name(child)
        child_name = self._wide_names.get(stand_in, stand_in)
        key = (parent.Tag(), child_name)
        self._counts[key] = self._counts.get(key, 0) + 1
        number = self._counts[key]
        component = self.shapes.AddComponent(parent, child, location)
        _name(component, f"{stand_in}:{number}")
        instance = f"{child_name}:{number}"
        self._children.setdefault(parent.Tag(), []).append((instance, child))
        return instance

    def leaf_paths(self, label: TDF_Label, prefix: str = "") -> list[str]:
        """Every part instance under `label`, as paths such as `Frame (SUB):1/Leg 870:3`."""
        paths = []
        for instance, child in self._children.get(label.Tag(), []):
            path = f"{prefix}{instance}"
            if child.Tag() in self._children:
                paths.extend(self.leaf_paths(child, path + "/"))
            else:
                paths.append(path)
        return paths

    def write_step(self, path: Path, unit: str = "MM", program: str = Y_UP_PROGRAM) -> None:
        """Write a STEP file. `unit` is the length unit inside it, such as "MM" or "INCH".
        `program` is the design program its header names, which tells Kinemate the up axis."""
        self.shapes.UpdateAssemblies()
        Interface_Static.SetCVal_s("write.step.schema", "AP214IS")
        Interface_Static.SetCVal_s("write.step.unit", unit)
        writer = STEPCAFControl_Writer()
        writer.SetColorMode(True)
        writer.SetNameMode(True)
        writer.Transfer(self.doc, STEPControl_AsIs)
        if not writer.Write(str(path)):
            raise RuntimeError(f"could not write {path}")
        text = path.read_text(encoding="ascii")
        text = re.sub(
            r"FILE_NAME\(.*?\);",
            f"FILE_NAME('{path.name}','{FIXED_TIMESTAMP}',(''),(''),"
            f"'Kinemate test machines','{program}','');",
            text,
            count=1,
            flags=re.DOTALL,
        )
        for stand_in, name in self._wide_names.items():
            # The writer may break a long line inside a name, so allow a line break anywhere.
            pattern = "\n?".join(re.escape(char) for char in stand_in)
            text = re.sub(
                pattern,
                lambda _, name=name, old=stand_in in self._old_names: _step_text(name, old),
                text,
            )
        # Plain ASCII but for the old names, which are CP1252.
        path.write_text(text, encoding="cp1252", newline="\n")

    def _name(self, label: TDF_Label, name: str, old_letters: bool = False) -> None:
        """OpenCascade's STEP writer garbles names outside ASCII. So the document holds a stand-in
        until the file is written, and `write_step` puts the name in the standard STEP way, or in
        the old way."""
        if not name.isascii():
            stand_in = f"~{len(self._wide_names)}~"
            self._wide_names[stand_in] = name
            if old_letters:
                self._old_names.add(stand_in)
            name = stand_in
        _name(label, name)

    def _color(self, label: TDF_Label, rgb: RGB) -> None:
        self.colors.SetColor(
            label, Quantity_Color(*rgb, Quantity_TOC_sRGB), XCAFDoc_ColorType.XCAFDoc_ColorSurf
        )


def _name(label: TDF_Label, name: str) -> None:
    TDataStd_Name.Set_s(label, TCollection_ExtendedString(name))


def _step_text(name: str, old_letters: bool = False) -> str:
    """`name` as STEP writes it inside quotes: other letters as \\X2\\ codes, as CAD programs do,
    or with `old_letters` as they are, for a file written in CP1252."""
    out = []
    for run in re.findall(r"[\x00-\x7f]+|[^\x00-\x7f]+", name):
        if run.isascii() or old_letters:
            out.append(run.replace("\\", "\\\\").replace("'", "''"))
        else:
            hex_text = run.encode("utf-16-be").hex().upper()
            out.append(f"\\X2\\{hex_text}\\X0\\")
    return "".join(out)


def _get_name(label: TDF_Label) -> str:
    attribute = TDataStd_Name()
    if not label.FindAttribute(TDataStd_Name.GetID_s(), attribute):
        raise ValueError("label has no name")
    return attribute.Get().ToExtString()
