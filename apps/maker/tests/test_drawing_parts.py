"""Draws every test part and looks at the whole sheet. The parts are made here: each is the entry of
the plan, as the web app works it out, and the finished shape that belongs to it. The other tests of
the drawings take their parts from here."""

from __future__ import annotations

import math
import re
import tempfile
from collections.abc import Callable
from functools import cache
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

import pytest
from build123d import (
    Align,
    Axis,
    Box,
    Cone,
    Cylinder,
    Location,
    Part,
    Plane,
    Polyline,
    Pos,
    chamfer,
    extrude,
    fillet,
    make_face,
)
from kinemate_maker.drawing import draw_part
from OCP.TopoDS import TopoDS_Shape

MACHINE = {"name": "Push Unit", "sizes": {}, "tolerances": "ISO 2768-mK"}
UP, DOWN = [0, 0, 1], [0, 0, -1]
Drawn = tuple[dict[str, Any], TopoDS_Shape]


def port(name: str, at: list[float], out: list[float], **more: Any) -> dict[str, Any]:
    along = more.pop("along", [0, 1, 0] if out[0] else [1, 0, 0])
    empty = {"pattern": None, "hole": None, "fit": None, "datum": None, "controls": [], "ra": None}
    return {"name": name, "at": at, "out": out, "along": along, "spots": [at], **empty, **more}


def hole(
    d: float, depth: float | None = None, head: tuple | None = None, thread: str | None = None
) -> dict[str, Any]:
    outer = float(thread[1:].split("x")[0]) if thread else d
    top = dict(zip(("d", "depth", "angle"), head, strict=False)) if head else None
    return {"d": d, "thread": thread, "outer": outer, "depth": depth, "head": top}


def fit(d: float, zone: str, upper: float, lower: float, why: str) -> dict[str, Any]:
    return {"d": d, "zone": zone, "why": why, "upper": upper, "lower": lower}


def control(kind: str, tol: float, to: str, why: str) -> dict[str, Any]:
    return {"kind": kind, "tol": tol, "to": list(to), "why": why}


def box(low: list[float], high: list[float]) -> dict[str, Any]:
    return {"shape": "box", "from": low, "to": high}


def round_block(at: list[float], axis: list[float], length: float, d: float, bore: float = 0):
    return {"shape": "round", "at": at, "axis": axis, "length": length, "d": d, "bore": bore}


def part(name: str, material: str, blocks: list, ports: list) -> dict[str, Any]:
    key = name.lower().replace(" ", "_")
    return {"id": key, "name": name, "kind": "made", "origin": "new", "does": name,
            "colour": "steel", "material": material, "density": 7.85, "build": None, "mass": None,
            "blocks": blocks, "ports": ports, "stock": None, "uses": [], "copies": []}  # fmt: skip


def _solid(blocks: list[dict]) -> Part:
    """The blocks as one body, each bore through its own block."""
    body = None
    for one in blocks:
        if one["shape"] == "box":
            size = [b - a for a, b in zip(one["from"], one["to"], strict=True)]
            middle = [(a + b) / 2 for a, b in zip(one["from"], one["to"], strict=True)]
            solid = Pos(*middle) * Box(*size)
        else:
            place = Plane(origin=one["at"], z_dir=one["axis"]).location
            base = (Align.CENTER, Align.CENTER, Align.MIN)
            solid = place * Cylinder(one["d"] / 2, one["length"], align=base)
            if one["bore"]:
                solid -= place * Cylinder(one["bore"] / 2, one["length"], align=base)
        body = solid if body is None else body + solid
    assert body is not None
    return body


def drilled(body: Part, ports: list[dict]) -> Part:
    """The body with every hole of the ports cut, as the maker does it."""
    base = (Align.CENTER, Align.CENTER, Align.MIN)
    for one in ports:
        cut = one["hole"]
        if not cut:
            continue
        for spot in one["spots"]:
            inward = [-x for x in one["out"]]
            place: Location = Plane(origin=spot, z_dir=inward).location
            deep = cut["depth"] or 1000
            body -= place * Cylinder(cut["d"] / 2, deep, align=base)
            if cut["head"]:
                wide, high = cut["head"]["d"] / 2, cut["head"]["depth"]
                low = wide - high if cut["head"].get("angle") else wide
                seat = (
                    Cone(wide, low, high, align=base)
                    if low < wide
                    else Cylinder(wide, high, align=base)
                )
                body -= place * seat
    return body


def grid(at: list[float], n: tuple[int, int], pitch: tuple[float, float]) -> dict[str, Any]:
    spots = [
        [at[0] + (i - (n[0] - 1) / 2) * pitch[0], at[1] + (j - (n[1] - 1) / 2) * pitch[1], at[2]]
        for j in range(n[1])
        for i in range(n[0])
    ]
    return {"spots": spots, "pattern": {"kind": "grid", "n": list(n), "pitch": list(pitch)}}


def circle(
    at: list[float], n: int, d: float, start: float = 0, plane: tuple = (0, 1)
) -> dict[str, Any]:
    spots = []
    for k in range(n):
        angle = math.radians(start + 360 * k / n)
        spot = list(at)
        spot[plane[0]] += d / 2 * math.cos(angle)
        spot[plane[1]] += d / 2 * math.sin(angle)
        spots.append(spot)
    return {"spots": spots, "pattern": {"kind": "circle", "n": n, "d": d}}


def _plate_body(blocks: list[dict], corner: float = 8, edge: float = 1) -> Part:
    body = _solid(blocks)
    body = fillet(body.edges().filter_by(Axis.Z), corner)
    ends = body.edges().group_by(Axis.Z)
    return chamfer(ends[0] + ends[-1], edge) if edge else body


PLATE = [box([-90, -45, 0], [90, 45, 15])]


def base_plate() -> Drawn:
    ports = [
        port("floor", [0, 0, 0], DOWN, datum={"letter": "B", "why": "It stands on this face"}),
        port("top", [0, 0, 15], UP, datum={"letter": "A", "why": "Cylinder and shafts stand on it"},
             controls=[control("flatness", 0.05, "", "The shafts must stand upright")],
             ra={"um": 1.6, "why": "Seat of the shafts"}),
        port("cylinder_screws", [0, 0, 0], DOWN, hole=hole(6.6, head=(11, 6.5)),
             **grid([0, 0, 0], (2, 2), (32.5, 32.5))),
        port("shaft_screws", [0, 0, 0], DOWN, hole=hole(6.6, head=(11, 6.5)),
             spots=[[-60, 0, 0], [60, 0, 0]]),
    ]  # fmt: skip
    return (
        part("Base Plate", "EN AW-6082 T6", PLATE, ports),
        drilled(_plate_body(PLATE), ports).wrapped,
    )


def top_plate() -> Drawn:
    ports = [
        port("under", [0, 0, 0], DOWN, datum={"letter": "A", "why": "It lies on the rod"}),
        port("rod_screw", [0, 0, 15], UP, hole=hole(9, head=(15, 9))),
        port("bushings", [0, 0, 15], UP, hole=hole(21), spots=[[-60, 0, 15], [60, 0, 15]],
             fit=fit(21, "H7", 0.021, 0, "Seat of the linear bushings"),
             controls=[control("position", 0.05, "A", "Both shafts must run without force")]),
        port("screws_left", [-60, 0, 15], UP, hole=hole(3.3, 10, thread="M4"),
             **circle([-60, 0, 15], 4, 32, 45)),
        port("screws_right", [60, 0, 15], UP, hole=hole(3.3, 10, thread="M4"),
             **circle([60, 0, 15], 4, 32, 45)),
    ]  # fmt: skip
    return (
        part("Top Plate", "EN AW-6082 T6", PLATE, ports),
        drilled(_plate_body(PLATE), ports).wrapped,
    )


def bracket() -> Drawn:
    """An L with a rib: a foot with two screws, a wall with a bore and four threads."""
    blocks = [box([0, -40, 0], [80, 40, 12]), box([0, -40, 0], [12, 40, 90])]
    ports = [
        port("foot", [40, 0, 0], DOWN, datum={"letter": "A", "why": "The bracket stands on it"}),
        port("foot_screws", [55, 0, 12], UP, hole=hole(9), spots=[[55, -25, 12], [55, 25, 12]]),
        port("bearing", [0, 0, 60], [-1, 0, 0], hole=hole(26),
             fit=fit(26, "H7", 0.021, 0, "Seat of the bearing"),
             controls=[control("parallelism", 0.05, "A", "The shaft runs level")],
             ra={"um": 1.6, "why": "Seat of the bearing"}),
        port("bearing_screws", [0, 0, 60], [-1, 0, 0], hole=hole(4.2, 10, thread="M5"),
             **circle([0, 0, 60], 4, 42, 45, (1, 2))),
    ]  # fmt: skip
    body = _solid(blocks)
    rib = make_face(Polyline((12, 12), (62, 12), (12, 40), close=True))
    body += extrude(Plane.XZ.offset(-5) * rib, 10)
    upright = [e for e in body.edges().filter_by(Axis.Z) if abs(e.center().X - 80) < 0.1]
    body = fillet(upright, 10)
    top = [e for e in body.edges().filter_by(Axis.X) if abs(e.center().Z - 90) < 0.1]
    body = fillet(top, 10)
    return part("Bearing Bracket", "S235JR", blocks, ports), drilled(body, ports).wrapped


def housing() -> Drawn:
    """A round bearing housing: a flange with six screws and a bore in three steps."""
    blocks = [
        round_block([0, 0, 0], UP, 14, 110, 40),
        round_block([0, 0, 14], UP, 30, 72, 40),
    ]
    ports = [
        port("mount", [0, 0, 0], DOWN, datum={"letter": "A", "why": "It lies on the frame"},
             ra={"um": 1.6, "why": "It lies on the frame"}),
        port("bearing", [0, 0, 44], UP, hole=hole(52, 18),
             fit=fit(52, "H7", 0.03, 0, "Seat of the bearing 6205"),
             datum={"letter": "B", "why": "The shaft runs in this bore"},
             controls=[control("perpendicularity", 0.02, "A", "The shaft stands square")],
             ra={"um": 0.8, "why": "Seat of the bearing 6205"}),
        port("screws", [0, 0, 14], UP, hole=hole(9, head=(15, 8)),
             **circle([0, 0, 14], 6, 90)),
    ]  # fmt: skip
    body = drilled(_solid(blocks), ports)
    rims = [e for e in body.edges() if e.geom_type.name == "CIRCLE" and e.radius in (55, 36)]
    rims = [e for e in rims if not (e.radius == 36 and e.center().Z < 20)]
    return part("Bearing Housing", "42CrMo4", blocks, ports), chamfer(rims, 1).wrapped


def shaft() -> Drawn:
    """A turned shaft with two seats, a shoulder, a thread in its end and broken edges."""
    east, west = [1, 0, 0], [-1, 0, 0]
    blocks = [
        round_block([0, 0, 0], east, 22, 20),
        round_block([22, 0, 0], east, 60, 25),
        round_block([82, 0, 0], east, 8, 34),
        round_block([90, 0, 0], east, 40, 25),
        round_block([130, 0, 0], east, 30, 18),
    ]
    ports = [
        port("seat_left", [0, 0, 0], west,
             fit=fit(20, "k6", 0.015, 0.002, "The bearing must not turn on the shaft"),
             datum={"letter": "A", "why": "The shaft runs about this seat"},
             ra={"um": 0.8, "why": "Seat of the bearing"}),
        port("seat_right", [160, 0, 0], east,
             fit=fit(18, "h6", 0, -0.011, "The pulley slides on by hand"),
             controls=[control("position", 0.02, "A", "The pulley runs true")]),
        port("end_screw", [0, 0, 0], west, hole=hole(5, 16, thread="M6")),
    ]  # fmt: skip
    body = drilled(_solid(blocks), ports)
    ends = [e for e in body.edges() if e.geom_type.name == "CIRCLE"]
    ends = [e for e in ends if (e.radius, round(e.center().X)) in ((10, 0), (9, 160))]
    return part("Drive Shaft", "C45", blocks, ports), chamfer(ends, 1.5).wrapped


def strip() -> Drawn:
    """A long thin plate with a row of slots' worth of holes."""
    blocks = [box([0, 0, 0], [600, 40, 8])]
    spots = [[40 + 130 * k, 20, 8] for k in range(5)]
    ports = [
        port("row", [300, 20, 8], UP, hole=hole(9), spots=spots),
        port("stop", [0, 20, 4], [-1, 0, 0], hole=None,
             datum={"letter": "A", "why": "All lengths start here"}),
    ]  # fmt: skip
    return part("Guide Strip", "S235JR", blocks, ports), drilled(_solid(blocks), ports).wrapped


def many_holes() -> Drawn:
    """A plate with many holes of five kinds, and none of them in the middle."""
    blocks = [box([0, 0, 0], [220, 140, 20])]
    ports = [
        port("face", [110, 70, 20], UP, ra={"um": 1.6, "why": "The rails lie on it"}),
        port("rail_left", [110, 20, 20], UP, hole=hole(5, 14, thread="M6"),
             **grid([110, 20, 20], (5, 1), (40, 0))),
        port("rail_right", [110, 120, 20], UP, hole=hole(5, 14, thread="M6"),
             **grid([110, 120, 20], (5, 1), (40, 0))),
        port("mounts", [110, 70, 20], UP, hole=hole(9, head=(15, 9)),
             spots=[[12, 70, 20], [208, 70, 20]]),
        port("motor", [150, 70, 20], UP, hole=hole(38),
             fit=fit(38, "H7", 0.025, 0, "Centring of the motor")),
        port("motor_screws", [150, 70, 20], UP, hole=hole(4.2, 12, thread="M5"),
             **circle([150, 70, 20], 4, 50, 45)),
        port("pins", [60, 50, 20], UP, hole=hole(6, 12), spots=[[60, 50, 20], [90, 90, 20]],
             fit=fit(6, "H7", 0.012, 0, "Dowel pins")),
    ]  # fmt: skip
    return (
        part("Mounting Plate", "EN AW-5083", blocks, ports),
        drilled(_plate_body(blocks, 6, 0.5), ports).wrapped,
    )


PARTS: dict[str, Callable[[], Drawn]] = {
    "base": base_plate,
    "top": top_plate,
    "bracket": bracket,
    "housing": housing,
    "shaft": shaft,
    "strip": strip,
    "many": many_holes,
}


def flanged_bearing() -> Drawn:
    """A square flange with a round stud on it: neither a plate nor a turned part."""
    blocks = [box([-40, -40, 0], [40, 40, 12]), round_block([0, 0, 12], UP, 20, 50, 30)]
    ports = [
        port("seat", [0, 0, 32], UP, hole=hole(30),
             fit=fit(30, "H7", 0.021, 0, "Seat of the bush"),
             controls=[control("perpendicularity", 0.03, "A", "The shaft stands square")]),
        port("foot", [0, 0, 0], DOWN, datum={"letter": "A", "why": "It lies on the plate"}),
        port("screws", [0, 0, 12], UP, hole=hole(6.6, head=(11, 6)),
             **grid([0, 0, 12], (2, 2), (60, 60))),
    ]  # fmt: skip
    return (
        part("Flange Bearing", "CuSn8", blocks, ports),
        drilled(_solid(blocks), ports).wrapped,
    )


def manifold() -> Drawn:
    """A block drilled from three sides."""
    blocks = [box([0, 0, 0], [100, 50, 40])]
    ports = [
        port("outlets", [50, 25, 40], UP, hole=hole(11.8, 20, thread="M14x1.5"),
             spots=[[20, 25, 40], [50, 25, 40], [80, 25, 40]]),
        port("feed", [0, 25, 20], [-1, 0, 0], hole=hole(8, 90)),
        port("mounts", [50, 0, 20], [0, -1, 0], hole=hole(5.5, head=(10, 5.5)),
             spots=[[10, 0, 8], [90, 0, 32]]),
    ]  # fmt: skip
    return (
        part("Valve Manifold", "EN AW-6082 T6", blocks, ports),
        drilled(_solid(blocks), ports).wrapped,
    )


def pocket_plate(deep: float = 8) -> Drawn:
    """A standing plate with a pocket that only the shape knows of."""
    blocks = [box([0, 0, 0], [70, 16, 120])]
    ports = [
        port("back", [35, 16, 60], [0, 1, 0], datum={"letter": "A", "why": "It lies on the post"}),
        port("screws", [35, 0, 60], [0, -1, 0], hole=hole(7),
             spots=[[10, 0, 10], [60, 0, 10], [10, 0, 110], [60, 0, 110]]),
    ]  # fmt: skip
    pocket = Pos(35, deep / 2, 60) * Box(40, deep, 60)
    body = _solid(blocks) - fillet(pocket.edges().filter_by(Axis.Y), 6)
    return part("Cover Plate", "POM-C", blocks, ports), drilled(body, ports).wrapped


def small_bush() -> Drawn:
    blocks = [
        round_block([0, 0, 0], [1, 0, 0], 8, 10, 6),
        round_block([8, 0, 0], [1, 0, 0], 2, 14, 6),
    ]
    ports = [
        port("outside", [0, 0, 0], [-1, 0, 0],
             fit=fit(10, "r6", 0.028, 0.019, "Pressed into the plate")),
        port("inside", [0, 0, 0], [-1, 0, 0], fit=fit(6, "F7", 0.022, 0.01, "The pin turns in it")),
    ]  # fmt: skip
    return part("Plain Bush", "CuSn8", blocks, ports), drilled(_solid(blocks), ports).wrapped


def big_plate() -> Drawn:
    blocks = [box([-600, -400, 0], [600, 400, 25])]
    ports = [
        port("table", [0, 0, 25], UP, hole=hole(10.2, thread="M12"),
             **grid([0, 0, 25], (6, 4), (200, 200))),
        port("feet", [0, 0, 25], UP, hole=hole(18), spots=[[-560, -360, 25], [560, -360, 25],
             [-560, 360, 25], [560, 360, 25]]),
    ]  # fmt: skip
    return part("Machine Table", "S355J2", blocks, ports), drilled(_solid(blocks), ports).wrapped


def pinned_wheel() -> Drawn:
    """A turned wheel with a bore, a cross pin through its hub and broken edges."""
    blocks = [round_block([0, 0, 0], UP, 14, 24, 16), round_block([0, 0, 14], UP, 12, 54, 16)]
    ports = [
        port("bore", [0, 0, 0], DOWN, fit=fit(16, "H7", 0.018, 0, "It sits on the spindle")),
        port("pin", [0, 12, 7], [0, 1, 0], hole=hole(4), fit=fit(4, "H7", 0.012, 0, "The pin")),
    ]  # fmt: skip
    body = drilled(_solid(blocks), ports)
    ends = [e for e in body.edges() if e.geom_type.name == "CIRCLE" and e.radius in (8, 12, 27)]
    ends = [e for e in ends if round(e.center().Z) in (0, 26)]
    return part("Pinned Wheel", "CuSn12", blocks, ports), chamfer(ends, 0.5).wrapped


def handle_pin() -> Drawn:
    """A pin whose one port has the thread in its end and the fit of the wall about it."""
    blocks = [round_block([0, 0, 0], UP, 60, 10), round_block([0, 0, 60], UP, 6, 18)]
    ports = [
        port("foot", [0, 0, 0], DOWN, hole=hole(4.2, 14, thread="M5"),
             fit=fit(10, "h9", 0, -0.036, "The grip turns on it")),
    ]  # fmt: skip
    return part("Handle Pin", "C45", blocks, ports), drilled(_solid(blocks), ports).wrapped


def two_seats() -> Drawn:
    """Two seats of one diameter with two fits, a hole across and a hole along the axis."""
    blocks = [
        round_block([0, 0, 0], UP, 50, 20),
        round_block([0, 0, 50], UP, 10, 26),
        round_block([0, 0, 60], UP, 20, 20),
    ]
    ports = [
        port("spigot", [0, 0, 80], UP, fit=fit(20, "g6", -0.007, -0.02, "The table turns on it")),
        port("seat", [0, 0, 25], DOWN, fit=fit(20, "k6", 0.015, 0.002, "The bearing sits on it")),
        port("across", [0, -13, 55], [0, -1, 0], hole=hole(5)),
        port("along", [0, 0, 80], UP, hole=hole(9, 30)),
    ]
    return part("Two Seats", "C45", blocks, ports), drilled(_solid(blocks), ports).wrapped


def stepped_column() -> Drawn:
    """A turned column: screws through its foot, and a stepped hole along its axis listed last."""
    blocks = [round_block([0, 0, 0], UP, 12, 110), round_block([0, 0, 12], UP, 50, 60)]
    ports = [
        port("foot", [0, 0, 12], UP, hole=hole(9), spots=[[42, 0, 12], [-42, 0, 12]]),
        port("middle", [0, 0, 62], UP, hole=hole(20, head=(36, 18))),
    ]
    return part("Column", "S355J2", blocks, ports), drilled(_solid(blocks), ports).wrapped


def flush_cover() -> Drawn:
    """A cover with countersunk screws of two sizes, and its edges broken."""
    blocks = [box([-80, -50, 0], [80, 50, 10])]
    ports = [
        port("small", [0, 0, 10], UP, hole=hole(6.6, head=(13.71, 3.555, 90)),
             **grid([0, 0, 10], (2, 2), (140, 80))),
        port("big", [0, 0, 10], UP, hole=hole(13.5, head=(27.21, 6.855, 90)),
             spots=[[-30, 0, 10], [30, 0, 10]]),
    ]  # fmt: skip
    return part("Flush Cover", "EN AW-6082", blocks, ports), drilled(
        _plate_body(blocks), ports
    ).wrapped


PARTS |= {
    "seats": two_seats,
    "column": stepped_column,
    "cover": flush_cover,
    "wheel": pinned_wheel,
    "pin": handle_pin,
    "flange": flanged_bearing,
    "manifold": manifold,
    "pocket": pocket_plate,
    "bush": small_bush,
    "table": big_plate,
}


_FOLDER = tempfile.TemporaryDirectory(prefix="kinemate-drawings-")


@cache
def built(name: str) -> Drawn:
    return PARTS[name]()


@cache
def sheet_of(name: str) -> tuple[dict[str, Any], Path]:
    """The report and the folder of a drawn part. Each is drawn once for all tests."""
    out = Path(_FOLDER.name) / name
    return draw_part(*built(name), MACHINE, out), out


def words_on(out: Path) -> list[str]:
    tree = ElementTree.parse(out / "drawing.svg")
    return [one.text or "" for one in tree.iter("{http://www.w3.org/2000/svg}text")]


@pytest.mark.parametrize("name", PARTS)
def test_every_sheet_is_clean_and_whole(name: str) -> None:
    report, out = sheet_of(name)
    assert report["crossings"] == 0
    assert report["missed"] == []
    kinds = ["pdf", "dxf", "svg", *([] if report["no_dwg"] else ["dwg"])]
    assert {file.name for file in out.iterdir()} == {f"drawing.{kind}" for kind in kinds}


WANTED = {
    "base": "6x|6.6|THRU|11|6.5|FAR SIDE|180|90|15|120|32.5|4x R8|A-A|0.05|Ra 1.6|Ra 3.2",
    "top": "2x|21| H7|+0.021|0|9|15|8x M4|10|32|(4x 90°)|2x 45°|120|180|90|4x R8",
    "bracket": "12|40|90|80|60|50|55|18|26|2x R10|4x M5|42|45°|Ra 1.6",
    "housing": "110|72|40|52|18|44|14|90|(6x 60°)|15|8|A-A|B|Ra 0.8",
    "shaft": "160|22|8|30|70|34|25|20 k6|+0.015|+0.002|18 h6|\u20130.011|M6|16|2x 1.5 x 45°",
    "strip": "600|40|8|4x 130 (=520)|9|5x",
    "many": "4x 40 (=160)|100|10x M6|14|38|50|(4x 90°)|60|30|196|150|220|140|20",
    "flange": "80|60|32|12|50|30|4x|6.6|A-A",
    "manifold": "100|50|40|80|24|2x 30 (=60)|3x M14x1.5|20|90",
    "pocket": "70|120|16|8|40|60|4x R6|50|100|A-A",
    "wheel": "16 H7|+0.018|THRU|4 H7|24|54|26|12|19",
    "pin": "M5|14|10 h9|\u20130.036|18|66|6",
    "seats": "20 g6|\u20130.007|20 k6|+0.015|26|20|30|80|25|5|9",
    "column": "110|60|12|62|2x|9|84|36|18|20|A-A",
    "cover": "4x|6.6|THRU|13.71|x 90°|2x|13.5|27.21|140|80|160|100|10|4x R8|Edges broken 1 x 45°",
    "table": "5x 200 (=1000)|3x 200 (=600)|24x M12|18|1120|720|1200|800|25",
}


@pytest.mark.parametrize("name", WANTED)
def test_every_size_of_the_plan_is_on_the_sheet(name: str) -> None:
    on = " ".join(words_on(sheet_of(name)[1]))
    gone = [
        want
        for want in WANTED[name].split("|")
        if not re.search(rf"(?<![\w.+]){re.escape(want.strip())}(?![\w.])", on)
    ]
    assert gone == []


@pytest.mark.parametrize("name", PARTS)
def test_the_title_block_says_what_it_is(name: str) -> None:
    report, out = sheet_of(name)
    on = words_on(out)
    part_ = built(name)[0]
    wanted = [part_["name"], part_["material"], MACHINE["name"], MACHINE["tolerances"]]
    for want in (*wanted, report["scale"], report["sheet"], "DRAFT", "Made with Kinemate"):
        assert want in on
    assert any(one.startswith("about ") for one in on)


@pytest.mark.parametrize("deep", [5, 11])
def test_a_pocket_is_measured_by_its_depth(deep: float, tmp_path: Path) -> None:
    draw_part(*pocket_plate(deep), MACHINE, tmp_path)
    assert str(deep) in words_on(tmp_path)
    # The digits 1 to 6 also name the columns of the sheet, two of each.
    assert words_on(tmp_path).count(str(16 - deep)) == (2 if 16 - deep < 7 else 0)


def window_plate() -> Drawn:
    """A plate with a big round window, its edges broken all round."""
    blocks = [box([0, 0, 0], [200, 140, 15])]
    body = _solid(blocks) - Pos(100, 70, 0) * Box(
        120, 80, 15, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )
    body = fillet(body.edges().filter_by(Axis.Z), 10)
    ends = body.edges().group_by(Axis.Z)
    return part("Window Plate", "EN AW-6082", blocks, []), chamfer(ends[0] + ends[-1], 1).wrapped


def tube_with_threads() -> Drawn:
    """A flange on a tube, with the same threads in both of its ends."""
    blocks = [box([-40, -40, -15], [40, 40, 0]), round_block([0, 0, 0], DOWN, 150, 60)]
    threads = {"hole": hole(4.2, 12, thread="M5")}
    ports = [
        port("bore", [0, 0, 0], UP, hole=hole(32)),
        port("top", [0, 0, 0], UP, **threads, **circle([0, 0, 0], 4, 44, 45)),
        port("end", [0, 0, -150], DOWN, **threads, **circle([0, 0, -150], 4, 44, 45)),
    ]
    body = _solid(blocks)
    body = chamfer(body.edges().group_by(Axis.Z)[0].sort_by(Axis.X)[-1], 1)
    return part("Tube", "EN AW-6082", blocks, ports), drilled(body, ports).wrapped


def test_the_same_holes_on_both_sides_are_said_once(tmp_path: Path) -> None:
    report = draw_part(*tube_with_threads(), MACHINE, tmp_path)
    assert (report["crossings"], report["missed"]) == (0, [])
    on = words_on(tmp_path)
    assert sum("M5" in one for one in on) == 1
    assert sum("BOTH SIDES" in one for one in on) == 1
    assert not any("FAR SIDE" in one for one in on)
    assert sum("(4x 90°)" in one for one in on) == 1
    assert on.count("45°") == 1


def test_a_hole_in_a_floor_opens_to_the_side_you_see(tmp_path: Path) -> None:
    """Of a part that came without a plan: a counterbore in the floor of a pocket is no hole from the far side."""
    nest = (
        Cylinder(40, 19) - Pos(0, 0, 5.5) * Cylinder(35.25, 8) + Pos(0, 0, -11.5) * Cylinder(15, 4)
    )
    for x in (-22, 22):
        nest = nest - Pos(x, 0, 0) * Cylinder(2.75, 40) - Pos(x, 0, 11) * Cylinder(5, 29.8)
    plan = {**part("Nest", "-", [], []), "blocks": []}
    report = draw_part(plan, nest.solid().wrapped, MACHINE, tmp_path)
    assert (report["crossings"], report["missed"]) == (0, [])
    on = words_on(tmp_path)
    assert not any("FAR SIDE" in one for one in on)
    assert sum("THRU" in one for one in on) == 1
    # It is a turned part, so each step has its length too.
    assert {"80", "30", "70.5", "23", "44"} <= set(on)


@pytest.mark.parametrize("through", [19, 31])
def test_a_bearing_seat_in_a_stepped_hole_says_its_fit(through: float, tmp_path: Path) -> None:
    """The fit belongs to the wide step, and the small hole behind it has none."""
    blocks = [box([-25, -30, 0], [25, 30, 20])]
    seat = port("seat", [0, 0, 20], UP, hole=hole(through, head=(32, 8)),
                fit=fit(32, "H7", 0.025, 0, "Seat of a bearing's outer ring."))  # fmt: skip
    body = drilled(_plate_body(blocks), [seat])
    block = part("Bearing Block", "EN AW-6082 T6", blocks, [seat])
    report = draw_part(block, body.wrapped, MACHINE, tmp_path)
    assert (report["crossings"], report["missed"]) == (0, [])


def test_holes_that_differ_on_the_two_sides_are_said_twice(tmp_path: Path) -> None:
    """Only the circle they share is still said once."""
    plan, shape = tube_with_threads()
    plan["ports"][1]["hole"] = {**plan["ports"][1]["hole"], "depth": 10}
    draw_part(plan, shape, MACHINE, tmp_path)
    on = words_on(tmp_path)
    assert sum("M5" in one for one in on) == 2
    assert sum("FAR SIDE" in one for one in on) == 1
    assert not any("BOTH SIDES" in one for one in on)
    assert sum("(4x 90°)" in one for one in on) == 1


def test_a_plate_lies_on_an_upright_a3_before_it_takes_an_a2(tmp_path: Path) -> None:
    """400 x 300 mm at 1:2 is too wide for a level A3 beside its title block, but not for one that
    stands."""
    blocks = [box([0, 0, 0], [400, 300, 15])]
    ports = [port("top", [200, 150, 15], UP, hole=hole(11),
                  **grid([200, 150, 15], (2, 2), (320, 200)))]  # fmt: skip
    body = drilled(_plate_body(blocks, 10), ports).wrapped
    report = draw_part(part("Base", "EN AW-6082", blocks, ports), body, MACHINE, tmp_path)
    assert (report["sheet"], report["scale"], report["crossings"]) == ("A3", "1:2", 0)


def test_the_sink_of_a_countersunk_head_is_no_broken_edge() -> None:
    on = " ".join(words_on(sheet_of("cover")[1]))
    assert not re.search(r"(3\.5\d?\d?|6\.8\d?\d?) x 45°", on)
