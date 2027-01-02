"""Shapes from the worked-out plan: its rough blocks, and the holes at its ports."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from build123d import (
    Align,
    Axis,
    Box,
    Compound,
    Cone,
    Cylinder,
    Location,
    Part,
    Plane,
    Pos,
    Solid,
    Vector,
    fillet,
)
from OCP.BinTools import BinTools
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS_Shape

LOW = (Align.CENTER, Align.CENTER, Align.MIN)
#: A cut starts this far outside, so no skin stays on the face.
OVER = 0.5
#: The file with a toothed part's shape as it was before its teeth were cut.
PLAIN = "plain.bin"


def read(path: str) -> TopoDS_Shape:
    shape = TopoDS_Shape()
    BinTools.Read_s(shape, path)
    if shape.IsNull():
        raise ValueError(f"can't read the shape in {path}")
    return shape


def plain(folder: Path) -> Path:
    """The file with a part's shape as it is drawn, and checked against all but its mate: with a blank in place of teeth."""
    return folder / PLAIN if (folder / PLAIN).exists() else folder / "body.bin"


def write(shape: TopoDS_Shape, path: str) -> None:
    BinTools.Write_s(shape, path)


def volume(shape: TopoDS_Shape) -> float:
    found = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, found)
    return float(found.Mass())


def placed(shape: TopoDS_Shape, where: TopLoc_Location) -> TopoDS_Shape:
    """`shape` moved for good: a shape that is only put somewhere loses its name in a STEP file."""
    return BRepBuilderAPI_Transform(shape, where.Transformation(), True).Shape()


def valid(shape: TopoDS_Shape) -> bool:
    return bool(BRepCheck_Analyzer(shape).IsValid())


def from_block(block: dict[str, Any]) -> Part:
    if block["shape"] == "box":
        low, high = Vector(*block["from"]), Vector(*block["to"])
        wide = high - low
        solid = Pos(*low) * Box(wide.X, wide.Y, wide.Z, align=(Align.MIN,) * 3)
        return tube(solid, block["tube"]) if block.get("tube") else solid
    place = Location(Plane(origin=Vector(*block["at"]), z_dir=Vector(*block["axis"])))
    made = Cylinder(block["d"] / 2, block["length"], align=LOW)
    if block["bore"]:
        made -= Cylinder(block["bore"] / 2, block["length"], align=LOW)
    return place * made


def tube(solid: Part, made: dict[str, Any]) -> Part:
    """A square or rectangular tube from the bar round it: its corners rounded and its hollow taken out."""
    axis = next(one for one, way in zip((Axis.X, Axis.Y, Axis.Z), made["axis"], strict=True) if way)
    bounds = solid.bounding_box()
    low, high = (
        [value + (0 if way else by) for value, way in zip(corner, made["axis"], strict=True)]
        for corner, by in ((bounds.min, made["t"]), (bounds.max, -made["t"]))
    )
    hollow = Pos(*low) * Box(
        *(b - a for a, b in zip(low, high, strict=True)), align=(Align.MIN,) * 3
    )
    outside = fillet(solid.edges().filter_by(axis), made["r"])
    return outside - fillet(hollow.edges().filter_by(axis), made["ri"])


def from_blocks(blocks: list[dict[str, Any]]) -> Part:
    """The rough shape: the blocks joined. Blocks that lie apart stay apart."""
    made = from_block(blocks[0])
    for block in blocks[1:]:
        made += from_block(block)
    return made


#: mm: a wider blind hole is milled or bored, so its floor is flat.
WIDEST_DRILL = 13


def hole_cutter(hole: dict[str, Any], through: float, flat: bool = False) -> Part:
    """What a hole takes away, opening at z = 0 and going along -z. A blind one ends in the drill's cone,
    but for one that is milled or bored: a wide one, or a seat for what has a fit there."""
    down = Location((0, 0, 0), (180, 0, 0))
    radius = hole["d"] / 2
    depth = hole["depth"]
    cutter = Pos(0, 0, -OVER) * Cylinder(radius, (depth or through) + OVER, align=LOW)
    if hole.get("long"):
        # Milled, so its floor is flat.
        ends = Pos(-hole["long"] / 2) * cutter + Pos(hole["long"] / 2) * cutter
        between = Box(hole["long"], hole["d"], (depth or through) + OVER, align=LOW)
        return down * (ends + Pos(0, 0, -OVER) * between).clean()
    if depth is not None and not flat and hole["d"] <= WIDEST_DRILL:
        cutter += Pos(0, 0, depth) * Cone(radius, 0, radius * 0.6, align=LOW)
    if hole["head"]:
        cutter += Pos(0, 0, -OVER) * head_cutter(hole["head"], OVER)
    return down * cutter


def head_cutter(head: dict[str, Any], over: float, wider: float = 0) -> Part:
    """The seat of a screw's head from z = 0 up, its mouth `over` from there: a counterbore, or a sink of 90 degrees."""
    wide, deep = head["d"] / 2 + wider, head["depth"]
    if not head.get("angle"):
        return Cylinder(wide, deep + over, align=LOW)
    return Cone(wide + over, wide - deep, deep + over, align=LOW)


def ends_of(port: dict[str, Any], spot: Vector) -> list[Vector]:
    """Where the round walls of a hole at `spot` have their axis: both ends of a slot."""
    long = port["hole"].get("long")
    half = Vector(*port["along"]) * ((long or 0) / 2)
    return [spot - half, spot + half] if long else [spot]


def places(port: dict[str, Any]) -> list[Location]:
    """Each spot of a port, with z out of the face."""
    return [
        Location(
            Plane(origin=Vector(*spot), x_dir=Vector(*port["along"]), z_dir=Vector(*port["out"]))
        )
        for spot in port["spots"]
    ]


def drill(body: Solid | Part, ports: list[dict[str, Any]], box: dict[str, Any]) -> Part:
    """Cuts every hole of the plan. The part's own program never does, so each one is where the plan says."""
    through = sum(b - a for a, b in zip(box["from"], box["to"], strict=True)) + 10
    cutters = [
        place * hole_cutter(port["hole"], through, flat=port.get("fit") is not None)
        for port in ports
        if port["hole"]
        for place in places(port)
    ]
    made = body - cutters if cutters else body
    solids = made.solids()
    return solids[0] if len(solids) == 1 else Compound(children=list(solids))
