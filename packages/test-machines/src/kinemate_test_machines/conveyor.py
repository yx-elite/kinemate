"""A two-layer pallet conveyor, built from scratch.

Every size and name here is invented for testing. Axes follow a typical CAD export:
Y is up, the conveyor runs along X, and Z goes across it. Units are millimetres.

The top layer carries pallets towards -X past three stations, each with a roller
stopper. The last station has a pop-up lift. The bottom layer returns pallets
towards +X. Each layer's drive motor sits at the end its belt runs towards.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from OCP.TDF import TDF_Label

from .cad import Assembly, box, compound, cut, cylinder, placement, prism_xz, quiet, top_face

NAME = "Test Conveyor TC-3000"
# The cable tray along the frame, in mm. The line makes one copy longer, as a real design change.
TRAY = "Cable Tray 100"
TRAY_LENGTH = 2800

TOP = 900  # top belt surface
BOTTOM = 500  # bottom belt surface
PULLEY_R = 40
PULLEY_X = 1440  # pulley centres at x = ±1440
BELT_Z = 150  # belt centres at z = ±150
RAIL_Z = 230  # side rail centres at z = ±230
LEG_X, LEG_Z = 1420, 270
STATIONS = (1000, 500, 0)  # pallet centres on the top layer, in flow order
RAISED_STOPPER = 2  # the stopper modelled up; the others are modelled down
STOPPER_STROKE = 25
POPUP_STROKE = 80
POPUP_FREE_TRAVEL = 10  # the carriage meets the pallet after this much travel
POPUP_LIFT = POPUP_STROKE - POPUP_FREE_TRAVEL  # how far the pallet is lifted
PALLET = 320

ALUMINIUM = (0.78, 0.79, 0.80)
BELT_BLACK = (0.10, 0.10, 0.11)
MOTOR_BLUE = (0.20, 0.33, 0.58)
COVER_GREY = (0.62, 0.64, 0.66)
ARROW_YELLOW = (0.96, 0.80, 0.10)
STEEL = (0.70, 0.71, 0.73)
PNEUMATIC = (0.86, 0.87, 0.90)
SENSOR_ORANGE = (0.90, 0.50, 0.12)
PALLET_WHITE = (0.88, 0.88, 0.86)
TRAY_GREY = (0.45, 0.46, 0.48)
CONNECTOR_GREEN = (0.20, 0.55, 0.32)
FASTENER_BLACK = (0.18, 0.18, 0.19)

FASTENER_NAMES = ("Socket Head Screw M6x16", "Washer M6", "Hex Nut M6")
# Names a careless STEP reader breaks: letters outside English, and the record end ";".
WIDE_NAME = "Flow Arrow Label é 中"
SEMICOLON_NAME = "Connector Block; 44-pin"
# Written as old European design programs write it: raw CP1252 bytes, not STEP codes. The dash is
# one of the letters CP1252 adds to Latin-1. It sits inside a sub-assembly, so a big file read in
# pieces meets it too.
OLD_LETTERS_NAME = "Gear Motor 90W \u2013 Antrieb Förderband"


def _fasteners(asm: Assembly) -> dict[str, TDF_Label]:
    screw = compound(cylinder(0, 0, 0, "Y", 5, 6), cylinder(0, -16, 0, "Y", 3, 16))
    washer = cut(cylinder(0, 0, 0, "Y", 6, 1.6), cylinder(0, -1, 0, "Y", 3.2, 4))
    hexagon = [(5.5, 0), (2.75, 4.76), (-2.75, 4.76), (-5.5, 0), (-2.75, -4.76), (2.75, -4.76)]
    nut = cut(prism_xz(hexagon, 0, 5), cylinder(0, -1, 0, "Y", 3.2, 7))
    names = dict(zip(FASTENER_NAMES, (screw, washer, nut), strict=True))
    return {name: asm.part(name, shape, FASTENER_BLACK) for name, shape in names.items()}


def _frame(asm: Assembly, fasteners: dict[str, TDF_Label]) -> TDF_Label:
    frame = asm.group("Frame (SUB)")
    rail = asm.part("Side Rail 3000", box(-1500, -40, -20, 3000, 80, 40), ALUMINIUM)
    for surface in (TOP, BOTTOM):
        for side in (-1, 1):
            asm.add(frame, rail, placement(0, surface - 50, side * RAIL_Z))

    leg = asm.part("Leg 870", box(-20, 0, -20, 40, TOP - 30, 40), ALUMINIUM)
    foot = asm.part("Levelling Foot M12", cylinder(0, 0, 0, "Y", 30, 20), BELT_BLACK)
    cross = asm.part("Cross Member 580", box(-20, -20, -290, 40, 40, 580), ALUMINIUM)
    for x in (-LEG_X, LEG_X):
        for z in (-LEG_Z, LEG_Z):
            asm.add(frame, leg, placement(x, 20, z))
            asm.add(frame, foot, placement(x, 0, z))
        for y in (150, BOTTOM - 150):
            asm.add(frame, cross, placement(x, y, 0))

    screw, washer, nut = (fasteners[name] for name in FASTENER_NAMES)
    for surface in (TOP, BOTTOM):
        for side in (-1, 1):
            for i in range(24):
                x = -1437.5 + i * 125
                asm.add(frame, washer, placement(x, surface - 10, side * RAIL_Z))
                asm.add(frame, screw, placement(x, surface - 8.4, side * RAIL_Z))
    for x in (-LEG_X, LEG_X):
        for y in (150, BOTTOM - 150):
            for z in (-200, 200):
                asm.add(frame, screw, placement(x, y + 20, z))
                asm.add(frame, nut, placement(x, y - 25, z))
    return frame


def _belt_module(asm: Assembly) -> TDF_Label:
    """One layer, drawn flowing towards -X with its motor at -X.

    Local origin is at pulley-centre height, so the belt surface is at y = +40.
    """
    module = asm.group("Belt Module (SUB)")
    strip = box(-PULLEY_X, PULLEY_R - 6, -30, 2 * PULLEY_X, 6, 60)
    return_strip = box(-PULLEY_X, -PULLEY_R, -30, 2 * PULLEY_X, 6, 60)
    belt = asm.part("Timing Belt 60", compound(strip, return_strip), BELT_BLACK)
    shaft = asm.part("Pulley Shaft 420", cylinder(0, 0, -210, "Z", 12, 420), STEEL)
    pulley = asm.part("Timing Pulley 80", cylinder(0, 0, -32, "Z", PULLEY_R, 64), ALUMINIUM)
    for side in (-1, 1):
        asm.add(module, belt, placement(0, 0, side * BELT_Z))
    for x in (-PULLEY_X, PULLEY_X):
        asm.add(module, shaft, placement(x, 0, 0))
        for side in (-1, 1):
            asm.add(module, pulley, placement(x, 0, side * BELT_Z))

    body = box(-PULLEY_X - 80, -80, 250, 160, 160, 200)
    motor_shape = compound(body, cylinder(-PULLEY_X, 0, 450, "Z", 55, 200))
    motor = asm.part(
        OLD_LETTERS_NAME,
        motor_shape,
        MOTOR_BLUE,
        faces=[(top_face(body), COVER_GREY)],
        old_letters=True,
    )
    asm.add(module, motor, placement())

    x0 = -PULLEY_X
    outline = [
        (x0 + 60, 335), (x0 - 20, 335), (x0 - 20, 320), (x0 - 70, 350),
        (x0 - 20, 380), (x0 - 20, 365), (x0 + 60, 365),
    ]  # fmt: skip
    arrow = asm.part(WIDE_NAME, prism_xz(outline, 80, 2), ARROW_YELLOW)
    asm.add(module, arrow, placement())
    return module


def _stopper_parts(asm: Assembly) -> tuple[TDF_Label, ...]:
    """The bracket, body, rod and roller. Both stopper units use these same parts, as in CAD."""
    return (
        asm.part("Stopper Bracket", box(-40, -160, -40, 80, 20, 80), ALUMINIUM),
        asm.part("Stopper Body", cylinder(0, -140, 0, "Y", 22, 100), PNEUMATIC),
        asm.part("Stopper Rod", cylinder(0, -95, 0, "Y", 8, 80), STEEL),
        asm.part("Stopper Roller", cylinder(0, 0, -15, "Z", 15, 30), BELT_BLACK),
    )


def _stopper(asm: Assembly, parts: tuple[TDF_Label, ...], raised: bool) -> TDF_Label:
    """Local origin: roller axis at belt-surface height, between the belts."""
    unit = asm.group("Stopper Unit (SUB)")
    bracket, body, rod, roller = parts
    lift = STOPPER_STROKE if raised else 0
    asm.add(unit, bracket, placement())
    asm.add(unit, body, placement())
    asm.add(unit, rod, placement(0, lift, 0))
    asm.add(unit, roller, placement(0, lift - 15, 0))
    return unit


def _popup(asm: Assembly, sensor: TDF_Label) -> TDF_Label:
    """Local origin: station centre at belt-surface height. Modelled fully extended."""
    unit = asm.group("Pop-up Unit (SUB)")
    body = asm.part("Compact Cylinder 80st", cylinder(0, -230, 0, "Y", 25, 100), PNEUMATIC)
    rod = asm.part("Cylinder Rod 16", cylinder(0, 0, 0, "Y", 8, 120), STEEL)
    carriage = asm.part("Lift Carriage", box(-120, 0, -100, 240, 10, 200), ALUMINIUM)
    for z in (-60, 60):
        asm.add(unit, body, placement(0, 0, z))
        asm.add(unit, rod, placement(0, POPUP_LIFT - 130, z))
    asm.add(unit, carriage, placement(0, POPUP_LIFT - 10, 0))
    asm.add(unit, sensor, placement(100, POPUP_LIFT - 10, 80))
    return unit


def _pallet(asm: Assembly) -> TDF_Label:
    pallet = asm.group("Pallet (SUB)")
    half = PALLET / 2
    plate = asm.part("Pallet Plate 320", box(-half, 0, -half, PALLET, 20, PALLET), PALLET_WHITE)
    pin = asm.part("Locating Pin 16", cylinder(0, 20, 0, "Y", 8, 25), STEEL)
    asm.add(pallet, plate, placement())
    for x in (-100, 100):
        asm.add(pallet, pin, placement(x, 0, 0))
    return pallet


def _connector(asm: Assembly) -> TDF_Label:
    """Lots of tiny faces, like a real connector, to test simplification."""
    block = box(-30, 0, -20, 60, 30, 40)
    holes = [
        cylinder(-25 + 5 * i, 20, -12 + 8 * j, "Y", 1.2, 11) for i in range(11) for j in range(4)
    ]
    return asm.part(SEMICOLON_NAME, cut(block, *holes), CONNECTOR_GREEN)


def build(
    asm: Assembly | None = None, name: str = NAME, tray_length: float = TRAY_LENGTH
) -> tuple[Assembly, TDF_Label, dict[str, Any]]:
    """The conveyor, in a new assembly or in `asm`. The line renames it and edits its tray."""
    quiet()
    asm = asm or Assembly()
    root = asm.group(name)

    fasteners = _fasteners(asm)
    asm.add(root, _frame(asm, fasteners), placement())

    module = _belt_module(asm)
    asm.add(root, module, placement(0, TOP - PULLEY_R, 0))
    asm.add(root, module, placement(0, BOTTOM - PULLEY_R, 0, rotate_y_deg=180))

    stopper = _stopper_parts(asm)
    lowered, raised = _stopper(asm, stopper, raised=False), _stopper(asm, stopper, raised=True)
    roller_x = []
    for n, station in enumerate(STATIONS, start=1):
        x = station - PALLET / 2 - 15
        roller_x.append(x)
        asm.add(root, raised if n == RAISED_STOPPER else lowered, placement(x, TOP, 0))

    sensor = asm.part("Proximity Sensor M12", cylinder(0, 0, 0, "Z", 6, 40), SENSOR_ORANGE)
    asm.add(root, _popup(asm, sensor), placement(STATIONS[-1], TOP, 0))
    for station in STATIONS:
        asm.add(root, sensor, placement(station, TOP + 10, -RAIL_Z - 20))

    pallet = _pallet(asm)
    pallets = [
        ("top", STATIONS[2], TOP + POPUP_LIFT),
        ("top", STATIONS[1], TOP),
        ("top", STATIONS[1] + PALLET, TOP),
        ("top", 1300, TOP),
        ("bottom", -900, BOTTOM),
        ("bottom", 200, BOTTOM),
    ]
    pallet_paths = []
    for layer, x, y in pallets:
        instance = asm.add(root, pallet, placement(x, y, 0))
        pallet_paths.append({"path": instance, "layer": layer, "x": x, "y": y})

    tray = asm.part(TRAY, box(-1400, 700, 300, tray_length, 40, 100), TRAY_GREY)
    asm.add(root, tray, placement())
    asm.add(root, _connector(asm), placement(1200, 740, 350))

    return asm, root, _truth(asm, root, roller_x, pallet_paths)


def _truth(
    asm: Assembly, root: TDF_Label, roller_x: list[float], pallets: list[dict[str, Any]]
) -> dict[str, Any]:
    paths = asm.leaf_paths(root)

    def leaf(path: str) -> str:
        return path.rsplit("/", 1)[-1].rsplit(":", 1)[0]

    def under(prefix: str, *names: str) -> list[str]:
        return [p for p in paths if p.startswith(prefix) and leaf(p) in names]

    pulley_parts = ("Timing Pulley 80", "Pulley Shaft 420")
    popup_parts = ("Cylinder Rod 16", "Lift Carriage", "Proximity Sensor M12")
    groups = {
        "pulleyTop": under("Belt Module (SUB):1/", *pulley_parts),
        "pulleyBottom": under("Belt Module (SUB):2/", *pulley_parts),
        "popup": under("Pop-up Unit (SUB):1/", *popup_parts),
        "pallet": [p for p in paths if p.startswith("Pallet (SUB):")],
    }
    for n in range(1, len(STATIONS) + 1):
        groups[f"stop{n}"] = under(f"Stopper Unit (SUB):{n}/", "Stopper Rod", "Stopper Roller")

    def drive(module: int, surface: float, end: int) -> dict[str, Any]:
        """The shaft at the motor end, `end` along X, and its pulleys: in each belt module the
        first shaft and the first two pulleys, as `_belt_module` adds them."""
        names = ("Pulley Shaft 420:1", "Timing Pulley 80:1", "Timing Pulley 80:2")
        at = [end * PULLEY_X, surface - PULLEY_R, 0]
        return {"at": at, "parts": [f"Belt Module (SUB):{module}/{name}" for name in names]}

    moving = {p for group in groups.values() for p in group}
    groups = {"static": [p for p in paths if p not in moving], **groups}

    motions = [
        {
            "group": f"stop{n}",
            "type": "linear",
            "axis": "+Y",
            "stroke": STOPPER_STROKE,
            "modelledAt": "up" if n == RAISED_STOPPER else "down",
        }
        for n in range(1, len(STATIONS) + 1)
    ]
    motions += [
        {
            "group": "popup",
            "type": "linear",
            "axis": "+Y",
            "stroke": POPUP_STROKE,
            "freeTravel": POPUP_FREE_TRAVEL,
            "modelledAt": POPUP_STROKE,
        },
        {"group": "pulleyTop", "type": "rotary", "axis": "Z", "drive": drive(1, TOP, -1)},
        {"group": "pulleyBottom", "type": "rotary", "axis": "Z", "drive": drive(2, BOTTOM, 1)},
    ]
    return {
        "name": NAME,
        "units": "mm",
        "up": "+Y",
        "flowAxis": "X",
        "layers": [
            {"name": "top", "beltSurfaceY": TOP, "direction": "-X", "motorEnd": "-X"},
            {"name": "bottom", "beltSurfaceY": BOTTOM, "direction": "+X", "motorEnd": "+X"},
        ],
        "stations": [
            {"n": n, "palletX": x, "stopperRollerX": rx, "popup": n == len(STATIONS)}
            for n, (x, rx) in enumerate(zip(STATIONS, roller_x, strict=True), start=1)
        ],
        "groups": groups,
        "motions": motions,
        "pallets": pallets,
        "fasteners": [p for p in paths if leaf(p) in FASTENER_NAMES],
        "specialNames": [WIDE_NAME, SEMICOLON_NAME, OLD_LETTERS_NAME],
        "counts": {"leafInstances": len(paths), "uniqueParts": len({leaf(p) for p in paths})},
    }


def write(out_dir: Path) -> tuple[Path, Path]:
    """Write test-conveyor.step and test-conveyor.truth.json into `out_dir`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    asm, _, truth = build()
    step = out_dir / "test-conveyor.step"
    asm.write_step(step)
    truth_path = out_dir / "test-conveyor.truth.json"
    truth_path.write_text(json.dumps(truth, indent=2) + "\n", encoding="utf-8", newline="\n")
    return step, truth_path
