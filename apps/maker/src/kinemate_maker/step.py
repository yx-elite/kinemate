"""The finished machine as a STEP file: every part once, with its name and colour, and its copies in their places."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from OCP import (
    TDF,
    Interface,
    Message,
    Quantity,
    STEPCAFControl,
    STEPControl,
    TCollection,
    TDataStd,
    TDocStd,
    XCAFApp,
    XCAFDoc,
)
from OCP.TopLoc import TopLoc_Location

from . import shapes
from .check import _matrix, location

Json = dict[str, Any]
#: Red, green and blue, 0 to 1, for each colour word of the plan.
COLOURS = {
    "steel": (0.72, 0.74, 0.77),
    "zinc": (0.62, 0.65, 0.69),
    "aluminium": (0.83, 0.85, 0.87),
    "black": (0.13, 0.14, 0.15),
    "frame": (0.32, 0.35, 0.39),
    "cover": (0.93, 0.94, 0.95),
    "clear": (0.90, 0.93, 0.94),
    "accent": (0.55, 0.60, 0.66),
    "plastic": (0.90, 0.90, 0.86),
    "rubber": (0.18, 0.18, 0.19),
    "brass": (0.80, 0.66, 0.36),
    "product": (0.76, 0.60, 0.42),
}


def titled(label: TDF.TDF_Label, name: str) -> None:
    TDataStd.TDataStd_Name.Set_s(label, TCollection.TCollection_ExtendedString(name))


def new_document() -> tuple[TDocStd.TDocStd_Document, XCAFDoc.XCAFDoc_ShapeTool]:
    """An empty document, and the tool that puts shapes in it."""
    for printer in Message.Message.DefaultMessenger_s().Printers():
        printer.SetTraceLevel(Message.Message_Gravity.Message_Fail)
    doc = TDocStd.TDocStd_Document(TCollection.TCollection_ExtendedString("MDTV-XCAF"))
    XCAFApp.XCAFApp_Application.GetApplication_s().InitDocument(doc)
    tool = XCAFDoc.XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    return doc, tool


def save(doc: TDocStd.TDocStd_Document, file: Path) -> None:
    """Writes the document as a STEP file in mm, with names and colours and nobody's own name in it."""
    Interface.Interface_Static.SetCVal_s("write.step.schema", "AP214IS")
    writer = STEPCAFControl.STEPCAFControl_Writer()
    Interface.Interface_Static.SetCVal_s("write.step.unit", "MM")
    writer.SetColorMode(True)
    writer.SetNameMode(True)
    writer.Transfer(doc, STEPControl.STEPControl_AsIs)
    if not writer.Write(str(file)):
        raise RuntimeError(f"could not write {file}")
    text = file.read_text("ascii")
    header = f"FILE_NAME('{file.name}','2027-01-01T00:00:00',(''),(''),'','Kinemate','');"
    file.write_text(
        re.sub(r"FILE_NAME\(.*?\);", lambda _: header, text, count=1, flags=re.DOTALL),
        "ascii",
        newline="\n",
    )


def write_step(name: str, parts: list[Json], folders: dict[str, str], file: Path) -> list[str]:
    """Writes the file. Gives each copy's name in it, in the order of the copies."""
    doc, tool = new_document()
    colours = XCAFDoc.XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    top = tool.NewShape()
    titled(top, _ascii(name))
    counts: dict[str, int] = {}
    made: dict[tuple[str, str, bytes], TDF.TDF_Label] = {}
    names: list[str] = []
    for part in parts:
        body = Path(folders[part["id"]]) / "body.bin"
        title = _ascii(part["name"])
        kind = (title, part["colour"], body.read_bytes())
        label = made.get(kind)
        if label is None:
            # Two different parts need two names, or a design program takes them for one.
            if any(other == title for other, _, _ in made):
                title = f"{title} ({part['id']})"
            shape = shapes.read(str(body))
            label = tool.AddShape(
                shapes.placed(shape.Located(TopLoc_Location()), shape.Location()), False
            )
            titled(label, title)
            colours.SetColor(
                label,
                Quantity.Quantity_Color(*COLOURS[part["colour"]], Quantity.Quantity_TOC_sRGB),
                XCAFDoc.XCAFDoc_ColorType.XCAFDoc_ColorSurf,
            )
            made[kind] = label
        for copy in part["copies"]:
            counts[title] = counts.get(title, 0) + 1
            placed = tool.AddComponent(top, label, location(_matrix(copy["place"])))
            titled(placed, f"{title}:{counts[title]}")
            names.append(f"{title}:{counts[title]}")
    tool.UpdateAssemblies()
    save(doc, file)
    return names


def _ascii(name: str) -> str:
    """The writer garbles other letters, so a name keeps to plain ones."""
    return (
        name.replace("°", " deg")
        .replace("\u00d7", "x")
        .replace("\u2013", "-")
        .encode("ascii", "ignore")
        .decode()
        .replace("/", "-")
        .strip()
        or "Part"
    )
