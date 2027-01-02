"""Writes the sheet as a DXF (R2010), for a CAD program: mm, one layer for each kind of line."""

from __future__ import annotations

from pathlib import Path as File

import ezdxf
from ezdxf import units
from ezdxf.document import Drawing

from .sheet import CAP, DASHES, Arc, Circle, Fill, Layer, Line, Path, Sheet, Text, dashes_of

COLOURS = {Layer.HIDDEN: 8, Layer.CENTRE: 1, Layer.DIMENSION: 5, Layer.HATCH: 8, Layer.SYMBOL: 5}
"""AutoCAD colour numbers, so the layers are easy to tell apart on a screen. 7 is the ink."""
LINE_TYPES = {Layer.HIDDEN: "KINEMATE_HIDDEN", Layer.CENTRE: "KINEMATE_CENTRE"}


def dashes(layer: Layer) -> list[float]:
    """The dashes of a layer as CAD programs count them: a gap is a length below zero."""
    return [d if k % 2 == 0 else -d for k, d in enumerate(DASHES[layer])]


def _new(sheet: Sheet) -> Drawing:
    doc = ezdxf.new("R2010")
    doc.units = units.MM
    doc.header["$LTSCALE"] = 1.0
    doc.header["$LWDISPLAY"] = 1
    doc.styles.add("KINEMATE", font="arial.ttf")
    doc.styles.add("KINEMATE_BOLD", font="arialbd.ttf")
    for layer, name in LINE_TYPES.items():
        # A DXF starts with the whole pattern's length.
        doc.linetypes.add(name, [sum(DASHES[layer]), *dashes(layer)])
    for layer in Layer:
        doc.layers.add(
            layer.value,
            color=COLOURS.get(layer, 7),
            linetype=LINE_TYPES.get(layer, "CONTINUOUS"),
            lineweight=round(sheet.line_width(layer) * 100),
        )
    return doc


def write_dxf(sheet: Sheet, file: File) -> None:
    doc = _new(sheet)
    space = doc.modelspace()
    for item in sheet.items:
        looks: dict[str, object] = {"layer": item.layer.value}
        if item.layer in DASHES and not isinstance(item, Text) and dashes_of(item) is None:
            looks["linetype"] = "CONTINUOUS"
        match item:
            case Line(a, b):
                space.add_line(a, b, looks)
            case Circle(middle, r):
                space.add_circle(middle, r, looks)
            case Arc(middle, r, start, end):
                space.add_arc(middle, r, start, end, dxfattribs=looks)
            case Path(points, _, closed):
                space.add_lwpolyline(points, close=closed, dxfattribs=looks)
            case Fill(points):
                # The last two corners of a SOLID stand crosswise, a habit from the first AutoCAD.
                four = points if len(points) == 4 else (*points, points[-1])
                space.add_solid((four[0], four[1], four[3], four[2]), looks)
            case Text():
                style = "KINEMATE_BOLD" if item.bold else "KINEMATE"
                looks |= {"style": style, "rotation": item.turn, "insert": item.at}
                if item.grey:
                    looks["color"] = 8
                space.add_text(item.words, height=item.size * CAP, dxfattribs=looks)
    doc.set_modelspace_vport(sheet.height, (sheet.width / 2, sheet.height / 2))
    doc.saveas(file)
