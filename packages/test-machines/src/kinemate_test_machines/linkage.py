"""Three small linkages, for testing pins: groups a pin joins so they move together.

- A swing cylinder: a cylinder on a swivel flange pushes a lever. The rod slides along the body,
  the body swings about its pivot pin with its flange, valve and switch, and the rod end is
  pinned to the lever, which turns about its shaft.
- A crank slider: a crank that spins drives a piston along a rail through a connecting rod.
- A four-bar: a crank turns a coupler that rocks a rocker.

Each is its own module, drawn with Z up, and every turn is about Z. The truth file of each says
what moves and where each pin is, in mm as drawn. A round pin on a joint's own axis looks the
same on either side of the joint, so `eitherSide` names the pins that may go with either.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.gp import gp_Ax1, gp_Dir, gp_Pnt, gp_Trsf, gp_Vec
from OCP.TopoDS import TopoDS_Shape

from .cad import Z_UP_PROGRAM, Assembly, box, compound, cylinder, placement, quiet

STEEL = (0.70, 0.71, 0.73)
DARK = (0.28, 0.30, 0.33)
ORANGE = (0.90, 0.50, 0.12)
BLUE = (0.20, 0.33, 0.58)

Point = tuple[float, float]


def _placed(shape: TopoDS_Shape, at: Point, degrees: float) -> TopoDS_Shape:
    """`shape`, drawn at the origin along +X, turned `degrees` about Z and moved to `at`."""
    turn = gp_Trsf()
    turn.SetRotation(gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1)), math.radians(degrees))
    move = gp_Trsf()
    move.SetTranslation(gp_Vec(at[0], at[1], 0))
    return BRepBuilderAPI_Transform(shape, move.Multiplied(turn), True).Shape()


def _angle(a: Point, b: Point) -> float:
    return math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))


def bar(a: Point, b: Point, width: float, z: float, height: float) -> TopoDS_Shape:
    """A flat link from `a` to `b` with round ends, `height` thick from `z` up."""
    length = math.dist(a, b)
    body = box(0, -width / 2, z, length, width, height)
    ends = [cylinder(x, 0, z, "Z", width / 2, height) for x in (0, length)]
    return _placed(compound(body, *ends), a, _angle(a, b))


def tube(a: Point, b: Point, radius: float, z: float) -> TopoDS_Shape:
    """A round bar from `a` to `b`, its middle at height `z`."""
    return _placed(cylinder(0, 0, z, "X", radius, math.dist(a, b)), a, _angle(a, b))


def block(at: Point, size: Point, z: float, height: float, degrees: float = 0) -> TopoDS_Shape:
    """A box `size` across, its middle at `at`, turned `degrees` about Z."""
    return _placed(box(-size[0] / 2, -size[1] / 2, z, size[0], size[1], height), at, degrees)


def pin(at: Point, radius: float, z: float, height: float) -> TopoDS_Shape:
    return cylinder(at[0], at[1], z, "Z", radius, height)


def _toward(a: Point, b: Point, by: float) -> Point:
    """The point `by` mm from `a` toward `b`."""
    length = math.dist(a, b)
    return (a[0] + (b[0] - a[0]) * by / length, a[1] + (b[1] - a[1]) * by / length)


Part = tuple[str, TopoDS_Shape, tuple[float, float, float]]


def _assembled(name: str, parts: list[Part]) -> Assembly:
    """One module: its parts, each placed as drawn, under the assembly `name`."""
    asm = Assembly()
    root = asm.group(name)
    for part, shape, color in parts:
        asm.add(root, asm.part(part, shape, color), placement())
    return asm


def _turn(id: str, origin: Point, parts: list[str], **more: Any) -> dict[str, Any]:
    """A group of the truth file that turns about Z through `origin`."""
    return {
        "id": id,
        "kind": "turn",
        "axis": [0, 0, 1],
        "origin": [*origin, 0],
        **more,
        "parts": parts,
    }


# The swing cylinder. The lever turns about its shaft O; the cylinder swings about its pivot P;
# the rod end is pinned to the lever at A. The rod runs out 80 mm.
SHAFT: Point = (0, -42.9)
PIVOT: Point = (68, -288.5)
LEVER_PIN: Point = (52, -72.8)
STROKE = 80
CYLINDER_Z = 46


def swing_cylinder() -> tuple[Assembly, dict[str, Any]]:
    name = "Test Swing Cylinder SC-1"
    way = _angle(PIVOT, LEVER_PIN)
    lever = compound(bar(SHAFT, LEVER_PIN, 24, 40, 12), bar(SHAFT, (-90, -20), 24, 40, 12))
    body = tube(_toward(PIVOT, LEVER_PIN, 15), _toward(PIVOT, LEVER_PIN, 175), 16, CYLINDER_Z)
    rod = tube(_toward(PIVOT, LEVER_PIN, 60), _toward(LEVER_PIN, PIVOT, 10), 6, CYLINDER_Z)
    clevis = compound(*(block(LEVER_PIN, (30, 26), z, 6, way) for z in (32, 54)))
    asm = _assembled(
        name,
        [
            ("Base Plate 300", box(-140, -340, -10, 300, 420, 10), DARK),
            ("Shaft Bearing", block(SHAFT, (44, 44), 0, 30), STEEL),
            ("Pivot Bracket", block(PIVOT, (50, 40), 0, 30), STEEL),
            ("Pivot Pin", pin(PIVOT, 6, 0, 64), STEEL),
            ("Lever", lever, BLUE),
            ("Lever Shaft", pin(SHAFT, 9, 0, 70), STEEL),
            ("Lever Pin", pin(LEVER_PIN, 6, 30, 32), STEEL),
            ("Swivel Flange", block(PIVOT, (36, 56), 32, 28, way), STEEL),
            ("Cylinder Body", body, STEEL),
            ("Valve Block", block(_toward(PIVOT, LEVER_PIN, 60), (40, 24), 62, 18, way), ORANGE),
            (
                "Reed Switch",
                block(_toward(PIVOT, LEVER_PIN, 150), (20, 8), CYLINDER_Z, 6, way),
                ORANGE,
            ),
            ("Piston Rod", rod, STEEL),
            ("Rod Clevis", clevis, STEEL),
        ],
    )
    at = f"{name}/"
    truth = {
        "kind": "linkage",
        "groups": [
            _turn("lever", SHAFT, [f"{at}Lever:1", f"{at}Lever Shaft:1", f"{at}Lever Pin:1"]),
            _turn(
                "body",
                PIVOT,
                [
                    f"{at}{part}:1"
                    for part in ("Swivel Flange", "Cylinder Body", "Valve Block", "Reed Switch")
                ],
            ),
            {
                "id": "rod",
                "kind": "slide",
                "axis": [LEVER_PIN[0] - PIVOT[0], LEVER_PIN[1] - PIVOT[1], 0],
                "travel": STROKE,
                "on": "body",
                "parts": [f"{at}Piston Rod:1", f"{at}Rod Clevis:1"],
            },
        ],
        "pins": [{"pin": "rod", "to": "lever", "at": [*LEVER_PIN, 0], "driver": "rod"}],
        "eitherSide": [f"{at}Lever Pin:1", f"{at}Pivot Pin:1"],
        "still": [
            f"{at}{part}:1"
            for part in ("Base Plate 300", "Shaft Bearing", "Pivot Bracket", "Pivot Pin")
        ],
    }
    return asm, truth


# The same swing cylinder as a customer would draw it: every part has a drawing number, never a
# catalog name. The cylinder is square, as a compact cylinder is. Its mount is either built into
# its barrel (a rear eye) or an in-house rear plate screwed onto its end cap. Either way a fixed
# bracket screwed to the base plate holds the pivot pin.
BARREL_FROM = {"built-in": 20, "bracket": 25}


def _along_cylinder(shape: TopoDS_Shape) -> TopoDS_Shape:
    """`shape`, drawn with the pivot at the origin and the rod along +X, placed on the drawing."""
    return _placed(shape, PIVOT, _angle(PIVOT, LEVER_PIN))


def _square(x0: float, x1: float, half: float, z: float = CYLINDER_Z) -> TopoDS_Shape:
    """A square bar from x0 to x1 along the cylinder, `half` each way from its middle."""
    return box(x0, -half, z - half, x1 - x0, 2 * half, 2 * half)


def customer_cylinder(mount: str) -> tuple[Assembly, dict[str, Any]]:
    """The swing cylinder with its `mount` "built-in" into its barrel, or an in-house "bracket"."""
    name = f"MW-{'3000' if mount == 'built-in' else '4000'}.00 LINKAGE (SUB)"
    start = BARREL_FROM[mount]
    # The eye reaches the barrel when it is built in, and the rear plate when it is welded to one.
    eye = compound(
        box(0, -10, CYLINDER_Z - 6, start if mount == "built-in" else start - 8, 20, 12),
        cylinder(0, 0, CYLINDER_Z - 6, "Z", 10, 12),
    )
    barrel = _square(start, start + 160, 20)
    # A clevis of two plates over and under the eye, on a foot down to the base plate.
    fixed = compound(
        *(box(-15, -14, z, 30, 28, 8) for z in (CYLINDER_Z - 16, CYLINDER_Z + 8)),
        box(-15, -14, 0, 30, 28, CYLINDER_Z - 16),
        box(-25, -24, 0, 50, 48, 6),
    )
    lever = compound(bar(SHAFT, LEVER_PIN, 24, 40, 12), bar(SHAFT, (-90, -20), 24, 40, 12))
    clevis = compound(
        *(block(LEVER_PIN, (30, 26), z, 6, _angle(PIVOT, LEVER_PIN)) for z in (32, 54))
    )
    cylinder_parts = [
        (
            "CYL-4080-A-01",
            _along_cylinder(compound(barrel, eye) if mount == "built-in" else barrel),
        ),
        (
            "CYL-4080-A-02",
            tube(_toward(PIVOT, LEVER_PIN, 60), _toward(LEVER_PIN, PIVOT, 10), 6, CYLINDER_Z),
        ),
        ("ISO 4032 - M10", _along_cylinder(_square(192, 200, 8))),
    ]
    asm = Assembly()
    root = asm.group(name)
    sub = asm.group("CYL-4080-A (SUB)")
    for part, shape in cylinder_parts:
        asm.add(sub, asm.part(part, shape, STEEL), placement())
    sub_path = asm.add(root, sub, placement())
    parts: list[Part] = [
        ("MW-1000.00", box(-140, -340, -10, 300, 420, 10), DARK),
        ("MW-1003.00", block(SHAFT, (44, 44), 0, 30), STEEL),
        ("MW-1001.00", lever, BLUE),
        ("MW-1002.00", pin(SHAFT, 9, 0, 70), STEEL),
        ("MW-1004.00", pin(LEVER_PIN, 6, 30, 32), STEEL),
        ("MW-1005.00", clevis, STEEL),
        ("MW-1006.00", _along_cylinder(fixed), STEEL),
        ("MW-1007.00", pin(PIVOT, 5, 0, CYLINDER_Z + 20), STEEL),
        ("VLV-G18-Q6", _along_cylinder(box(start + 10, -10, CYLINDER_Z + 20, 24, 20, 14)), ORANGE),
        ("SNS-M8-PNP", _along_cylinder(box(start + 120, -24, CYLINDER_Z - 3, 20, 4, 6)), ORANGE),
    ]
    # The fixed bracket's two screws into the base plate.
    parts += [
        ("ISO 4762 - M8x16", _along_cylinder(cylinder(-20 * side, 0, -10, "Z", 4, 16)), DARK)
        for side in (1, -1)
    ]
    if mount == "bracket":
        plate = compound(box(start - 8, -24, CYLINDER_Z - 24, 8, 48, 48), eye)
        parts.append(("MW-4003.00", _along_cylinder(plate), BLUE))
        corners = [(y, z) for y in (-14, 14) for z in (-14, 14)]
        parts += [
            (
                "ISO 4762 - M6x20",
                _along_cylinder(cylinder(start - 10, y, CYLINDER_Z + z, "X", 3, 20)),
                DARK,
            )
            for y, z in corners
        ]
    for part, shape, color in parts:
        asm.add(root, asm.part(part, shape, color), placement())
    at = f"{name}/"
    count = {}
    paths = []
    for part, _, _ in parts:
        count[part] = count.get(part, 0) + 1
        paths.append(f"{at}{part}:{count[part]}")
    cylinder_path = f"{at}{sub_path}/"
    swinging = [f"{cylinder_path}CYL-4080-A-01:1", f"{at}VLV-G18-Q6:1", f"{at}SNS-M8-PNP:1"]
    if mount == "bracket":
        swinging += [f"{at}MW-4003.00:1", *(f"{at}ISO 4762 - M6x20:{n}" for n in range(1, 5))]
    lever_parts = [f"{at}MW-1001.00:1", f"{at}MW-1002.00:1", f"{at}MW-1004.00:1"]
    rod_parts = [
        f"{cylinder_path}CYL-4080-A-02:1",
        f"{cylinder_path}ISO 4032 - M10:1",
        f"{at}MW-1005.00:1",
    ]
    truth = {
        "kind": "linkage",
        "mount": mount,
        "groups": [
            _turn("lever", SHAFT, lever_parts),
            _turn("body", PIVOT, swinging),
            {
                "id": "rod",
                "kind": "slide",
                "axis": [LEVER_PIN[0] - PIVOT[0], LEVER_PIN[1] - PIVOT[1], 0],
                "travel": STROKE,
                "on": "body",
                "parts": rod_parts,
            },
        ],
        "pins": [{"pin": "rod", "to": "lever", "at": [*LEVER_PIN, 0], "driver": "rod"}],
        "eitherSide": [f"{at}MW-1004.00:1", f"{at}MW-1007.00:1"],
        "still": [path for path in paths if path not in swinging + lever_parts + rod_parts],
    }
    return asm, truth


# The crank slider: a 50 mm crank about the origin, a 150 mm rod, and a piston that slides along
# X between 100 and 200 mm.
CRANK = 50
ROD = 150


def crank_slider() -> tuple[Assembly, dict[str, Any]]:
    name = "Test Crank Slider CS-1"
    crank_pin: Point = (CRANK, 0)
    wrist: Point = (CRANK + ROD, 0)
    asm = _assembled(
        name,
        [
            ("Base Plate 360", box(-90, -90, -10, 360, 180, 10), DARK),
            ("Crank Bearing", pin((0, 0), 18, 0, 12), STEEL),
            ("Guide Rail", box(60, -20, 0, 190, 40, 10), STEEL),
            ("Crank Disc", cylinder(0, 0, 12, "Z", 70, 10), BLUE),
            ("Crank Pin", pin(crank_pin, 6, 12, 32), STEEL),
            ("Connecting Rod", bar(crank_pin, wrist, 20, 24, 10), ORANGE),
            ("Piston Block", block(wrist, (50, 36), 10, 36), BLUE),
            ("Wrist Pin", pin(wrist, 6, 10, 46), STEEL),
        ],
    )
    at = f"{name}/"
    piston = [f"{at}Piston Block:1", f"{at}Wrist Pin:1"]
    truth = {
        "kind": "linkage",
        "groups": [
            _turn("crank", (0, 0), [f"{at}Crank Disc:1", f"{at}Crank Pin:1"], spins=True),
            _turn("rod", crank_pin, [f"{at}Connecting Rod:1"], spins=True, on="crank"),
            {
                "id": "piston",
                "kind": "slide",
                "axis": [1, 0, 0],
                "travel": 2 * CRANK,
                "parts": piston,
            },
        ],
        "pins": [{"pin": "rod", "to": "piston", "at": [*wrist, 0], "driver": "crank"}],
        "still": [f"{at}Base Plate 360:1", f"{at}Crank Bearing:1", f"{at}Guide Rail:1"],
    }
    return asm, truth


# The four-bar: ground pivots 200 mm apart, a 60 mm crank, a 200 mm coupler and a 160 mm rocker.
GROUND = 200
FOUR_CRANK = 60
COUPLER = 200
ROCKER = 160


def _meet(a: Point, b: Point, from_a: float, from_b: float) -> Point:
    """The point `from_a` from `a` and `from_b` from `b`, on the upper side of the line a to b."""
    apart = math.dist(a, b)
    along = (from_a**2 - from_b**2 + apart**2) / (2 * apart)
    up = math.sqrt(from_a**2 - along**2)
    ex = ((b[0] - a[0]) / apart, (b[1] - a[1]) / apart)
    return (a[0] + ex[0] * along - ex[1] * up, a[1] + ex[1] * along + ex[0] * up)


def four_bar() -> tuple[Assembly, dict[str, Any]]:
    name = "Test Four Bar FB-1"
    rocker_pivot: Point = (GROUND, 0)
    crank_pin: Point = (0, FOUR_CRANK)
    joint = _meet(crank_pin, rocker_pivot, COUPLER, ROCKER)
    asm = _assembled(
        name,
        [
            ("Base Plate 320", box(-80, -80, -10, 360, 320, 10), DARK),
            ("Pivot Block", block((0, 0), (40, 40), 0, 10), STEEL),
            ("Pivot Block", block(rocker_pivot, (40, 40), 0, 10), STEEL),
            ("Crank Link", bar((0, 0), crank_pin, 20, 10, 8), BLUE),
            ("Coupler Link", bar(crank_pin, joint, 20, 18, 8), ORANGE),
            ("Rocker Link", bar(rocker_pivot, joint, 20, 10, 8), BLUE),
            ("Link Pin", pin(crank_pin, 5, 10, 20), STEEL),
            ("Link Pin", pin(joint, 5, 10, 20), STEEL),
        ],
    )
    at = f"{name}/"
    truth = {
        "kind": "linkage",
        "groups": [
            _turn("crank", (0, 0), [f"{at}Crank Link:1", f"{at}Link Pin:1"], spins=True),
            _turn("coupler", crank_pin, [f"{at}Coupler Link:1"], spins=True, on="crank"),
            _turn("rocker", rocker_pivot, [f"{at}Rocker Link:1", f"{at}Link Pin:2"]),
        ],
        "pins": [
            {
                "pin": "coupler",
                "to": "rocker",
                "at": [round(joint[0], 3), round(joint[1], 3), 0],
                "driver": "crank",
            }
        ],
        "still": [f"{at}Base Plate 320:1", f"{at}Pivot Block:1", f"{at}Pivot Block:2"],
    }
    return asm, truth


MACHINES = {
    "test-swing-cylinder": swing_cylinder,
    "test-cylinder-built-in": lambda: customer_cylinder("built-in"),
    "test-cylinder-bracket": lambda: customer_cylinder("bracket"),
    "test-crank-slider": crank_slider,
    "test-four-bar": four_bar,
}


def write(out_dir: Path) -> tuple[Path, ...]:
    """Write each linkage's STEP file and truth file into `out_dir`."""
    quiet()
    out_dir.mkdir(parents=True, exist_ok=True)
    paths: list[Path] = []
    for name, build in MACHINES.items():
        asm, truth = build()
        asm.write_step(out_dir / f"{name}.step", "MM", Z_UP_PROGRAM)
        truth_path = out_dir / f"{name}.truth.json"
        truth_path.write_text(json.dumps(truth, indent=2) + "\n", encoding="utf-8", newline="\n")
        paths += [out_dir / f"{name}.step", truth_path]
    return tuple(paths)
