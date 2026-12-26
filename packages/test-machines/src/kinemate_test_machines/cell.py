"""A small pick-and-place assembly cell, built from scratch.

Every size and name here is invented for testing. Z is up and units are millimetres, so this
machine tests the other up axis from the conveyor's.

An index table turns 90 degrees a cycle about Z through its centre, with four fixtures. Three
housings sit in three of them. A gantry over the table has an X carriage, a Z lift on the carriage
and two gripper jaws on the lift. It takes a cap from a fixed infeed nest and presses it onto the
housing at the load position, where a swing clamp holds the housing. One index on, at the unload
position, a pusher on the table's fixed centre plate pushes the finished part onto a short belt
that an outfeed lift holds up level with the fixtures. The lift lowers, the belt runs, and the part
leaves the machine. So a lift carries a belt: a mechanism that moves rides on another.

With `revised`, it is built as its second revision, after a designer's changes. `cell_rev02.py` says
what they are and writes that one.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

from OCP.TDF import TDF_Label

from .cad import (
    Z_UP_PROGRAM,
    Assembly,
    box,
    compound,
    cut,
    cylinder,
    part_name,
    paths_under,
    placement,
    quiet,
)

NAME = "Test Cell AC-450"

BASE = 20  # top of the base plate
TABLE_TOP = 260  # top of the turning table ring, high enough for the outfeed lift to lower
TABLE_R = 170
FIXTURE_R = 140  # fixture centres, 90 degrees apart, the first on +X
FIXTURE_TOP = TABLE_TOP + 8  # where a housing stands
HOUSING = 40  # a housing is a 40 mm cube
INDEX = 90  # how far the table turns a cycle, counter-clockwise seen from above
LOAD_ANGLE = 180  # the load position, under the gantry
LOAD_X = -FIXTURE_R  # where the load position is, on the gantry's line along X
UNLOAD_ANGLE = LOAD_ANGLE + INDEX  # the unload position, one index on
HOUSING_ANGLES = (LOAD_ANGLE, 0, 90)  # the housings as drawn: the unload fixture is empty
REVISED_HOUSING_ANGLES = (0, 90, LOAD_ANGLE)  # the same ones in another order: other copy numbers

NEST_X = -440  # the infeed nest, under the gantry's line
NEST_MOVED = -30  # how far along X the revised cell moves the nest, with the cap in it
CAP_SEAT = FIXTURE_TOP + HOUSING  # a cap's flange sits here, in the nest and on a housing
CARRIAGE_STROKE = LOAD_X - NEST_X  # from over the nest to over the load position
CARRIAGE_DRAWN = 100
LIFT_STROKE = 100
LIFT_DRAWN = LIFT_STROKE  # drawn up
JAW_STROKE = 6
JAW_GAP = 14 + JAW_STROKE  # an open jaw's inner face, from the gripper's centre line
JAW_LOW = CAP_SEAT - 8  # where the jaws' bottom is with the lift down, around the cap's flange

CLAMP_POST = (LOAD_X, 130)  # the swing clamp's post, beside the load position
CLAMP_ANGLE = 90  # from open, along -X, to closed, along -Y onto the housing
CLAMP_DRAWN = CLAMP_ANGLE  # drawn closed

PUSHER_STROKE = 80
PUSHER_FREE = 20  # the pusher plate meets the part after this much travel
PUSHER_FRONT = FIXTURE_R - HOUSING / 2 - PUSHER_FREE  # its front, from the table centre, drawn back
PUSHED = FIXTURE_R + PUSHER_STROKE - PUSHER_FREE  # a pushed part's centre, from the table centre

# The outfeed lift holds a short belt along -Y, beyond the unload position. Drawn up, the belt's top
# is level with the fixtures, so the pusher pushes the part straight onto it.
OUTFEED_STROKE = 150
OUTFEED_DRAWN = OUTFEED_STROKE  # drawn up
BELT_TOP = FIXTURE_TOP
PULLEY_R = 15
PULLEY_Z = BELT_TOP - PULLEY_R
BELT_NEAR = -(TABLE_R + PULLEY_R + 3)  # the near pulley's centre, just clear of the table
BELT_FAR = BELT_NEAR - 200  # the far pulley's, at the end the belt runs to, with the motor

ALUMINIUM = (0.78, 0.79, 0.80)
STEEL = (0.70, 0.71, 0.73)
DARK = (0.18, 0.18, 0.19)
PNEUMATIC = (0.86, 0.87, 0.90)
TABLE_GREY = (0.45, 0.46, 0.48)
FIXTURE_ORANGE = (0.90, 0.50, 0.12)
HOUSING_WHITE = (0.88, 0.88, 0.86)
CAP_GREEN = (0.20, 0.55, 0.32)
GUARD_CLEAR = (0.80, 0.86, 0.90)

SCREW = "Socket Head Screw M5x12"
FASTENER_NAMES = (SCREW,)


def _around(radius: float, angle: float) -> tuple[float, float]:
    """The point `radius` from the table centre at `angle` degrees, counter-clockwise from +X."""
    turn = math.radians(angle)
    # Adding 0 turns -0.0 into 0.0.
    return round(radius * math.cos(turn), 6) + 0, round(radius * math.sin(turn), 6) + 0


def _index_table(asm: Assembly, screw: TDF_Label) -> TDF_Label:
    """A ring that turns on its drive, round a fixed centre column and plate. The fixtures and
    their screws are fixed to the ring. Each fixture is open along its radius, so a part can be
    pushed out of it."""
    table = asm.group("Index Table (SUB)")
    tall = TABLE_TOP - 20 - BASE
    drive = cut(cylinder(0, 0, BASE, "Z", 90, tall), cylinder(0, 0, BASE - 1, "Z", 55, tall + 2))
    asm.add(table, asm.part("Index Drive 180", drive, DARK), placement())
    asm.add(
        table,
        asm.part("Centre Column 100", cylinder(0, 0, BASE, "Z", 50, TABLE_TOP + 5 - BASE), STEEL),
        placement(),
    )
    plate = cylinder(0, 0, TABLE_TOP + 5, "Z", 90, 10)
    asm.add(table, asm.part("Centre Plate 180", plate, ALUMINIUM), placement())
    ring = cut(
        cylinder(0, 0, TABLE_TOP - 20, "Z", TABLE_R, 20),
        cylinder(0, 0, TABLE_TOP - 21, "Z", 60, 22),
    )
    asm.add(table, asm.part("Table Ring 340", ring, TABLE_GREY), placement())
    # Local X runs out along the fixture's radius.
    rails = [box(-30, side, 8, 60, 5, 6) for side in (-25, 20)]
    fixture = asm.part(
        "Fixture Plate 60", compound(box(-30, -25, 0, 60, 50, 8), *rails), FIXTURE_ORANGE
    )
    for angle in range(0, 360, 90):
        asm.add(
            table, fixture, placement(*_around(FIXTURE_R, angle), TABLE_TOP, rotate_z_deg=angle)
        )
        for along in (-25, 25):
            asm.add(table, screw, placement(*_around(FIXTURE_R + along, angle), FIXTURE_TOP - 4))
    return table


def _housing(asm: Assembly) -> TDF_Label:
    """Local origin: the centre of its base. The label faces +X."""
    housing = asm.group("Housing (SUB)")
    half = HOUSING / 2
    body = cut(box(-half, -half, 0, HOUSING, HOUSING, HOUSING), cylinder(0, 0, 30, "Z", 9.5, 11))
    asm.add(housing, asm.part("Housing Body 40", body, HOUSING_WHITE), placement())
    label = asm.part("Housing Label", box(half, -12, 10, 1, 24, 20), DARK)
    asm.add(housing, label, placement())
    return housing


def _cap(asm: Assembly) -> TDF_Label:
    """Local origin: the bottom of its flange. Its spigot goes down into a 9.5 mm bore."""
    shape = compound(cylinder(0, 0, 0, "Z", 14, 10), cylinder(0, 0, -8, "Z", 9, 8))
    return asm.part("Cap 28", shape, CAP_GREEN)


def _gantry(asm: Assembly, revised: bool) -> tuple[TDF_Label, float]:
    """The gantry, with its carriage drawn `CARRIAGE_DRAWN` from over the nest, its lift up and
    its jaws open. Returns it and the carriage's x as drawn."""
    gantry = asm.group("Gantry (SUB)")
    # Drawn up: the jaws' bottom is a full stroke over where it grips a cap.
    low = JAW_LOW + LIFT_DRAWN
    beam = low + 120
    post = asm.part("Gantry Post 500", box(-20, 60, BASE, 40, 60, beam - BASE), ALUMINIUM)
    for x in (-580, 230):
        asm.add(gantry, post, placement(x, 0, 0))
    long = 900 if revised else 850
    asm.add(
        gantry,
        asm.part(f"Gantry Beam {long}", box(-600, 60, beam, long, 60, 60), ALUMINIUM),
        placement(),
    )
    asm.add(
        gantry,
        asm.part("Linear Rail 500", box(-560, 52, beam + 20, 500, 8, 20), STEEL),
        placement(),
    )

    carriage = asm.group("X Carriage (SUB)")
    asm.add(
        carriage,
        asm.part("Carriage Plate", box(-40, 17, low + 100, 80, 30, 80), ALUMINIUM),
        placement(),
    )
    asm.add(
        carriage, asm.part("Guide Block", box(-35, 46, low + 135, 70, 10, 30), STEEL), placement()
    )
    body = asm.part("Lift Cylinder 100st", cylinder(0, 5, low + 155, "Z", 12, 120), PNEUMATIC)
    asm.add(carriage, body, placement())

    lift = asm.group("Z Lift (SUB)")
    asm.add(
        lift, asm.part("Lift Rod 10", cylinder(0, 5, low + 140, "Z", 5, 130), STEEL), placement()
    )
    plate = box(-25, -10, low + 45, 50, 27, 115 if revised else 105)
    asm.add(lift, asm.part("Lift Plate", plate, ALUMINIUM), placement())
    gripper = asm.part("Gripper Body", box(-25, -35, low + 25, 50, 70, 20), DARK)
    asm.add(lift, gripper, placement())

    x = NEST_X + CARRIAGE_DRAWN
    asm.add(gantry, carriage, placement(x, 0, 0))
    asm.add(gantry, lift, placement(x, 0, 0))
    # One jaw part, placed twice: the second turned half round, so the two face each other. The
    # revised cell holds them in the lift, in the same places.
    jaw = asm.part("Gripper Jaw 30", box(-8, 0, 0, 16, 10, 25), STEEL)
    holder, along = (lift, 0) if revised else (gantry, x)
    asm.add(holder, jaw, placement(along, JAW_GAP, low))
    asm.add(holder, jaw, placement(along, -JAW_GAP, low, rotate_z_deg=180))
    return gantry, x


def _swing_clamp(asm: Assembly, revised: bool) -> TDF_Label:
    """Local origin: the post's axis on the base plate. Drawn closed: the arm along -Y, its pad on
    the housing at the load position. The revised cell draws it open, along -X."""
    clamp = asm.group("Swing Clamp (SUB)")
    reach = CLAMP_POST[1] - HOUSING / 2  # from the post's axis to the housing's face
    asm.add(
        clamp,
        asm.part("Clamp Post 30", cylinder(0, 0, BASE, "Z", 15, FIXTURE_TOP + 12 - BASE), STEEL),
        placement(),
    )
    actuator = asm.part("Rotary Actuator", cylinder(0, 0, FIXTURE_TOP - 3, "Z", 22, 20), PNEUMATIC)
    asm.add(clamp, actuator, placement())
    arm = asm.part(
        "Swing Arm 110", box(-10, -(reach - 6), FIXTURE_TOP + 17, 20, reach + 4, 10), ALUMINIUM
    )
    pad = asm.part("Clamp Pad", box(-12, -reach, FIXTURE_TOP + 12, 24, 6, 20), DARK)
    for part in (arm, pad):
        asm.add(clamp, part, placement(rotate_z_deg=-CLAMP_ANGLE if revised else 0))
    return clamp


def _pusher(asm: Assembly) -> TDF_Label:
    """On the fixed centre plate, pushing along -Y out of the unload fixture. Drawn back."""
    pusher = asm.group("Pusher Unit (SUB)")
    middle = FIXTURE_TOP + 24
    bracket = asm.part("Pusher Bracket", box(-22, -45, TABLE_TOP + 15, 44, 100, 3), ALUMINIUM)
    asm.add(pusher, bracket, placement())
    body = asm.part("Pusher Cylinder 80st", cylinder(0, -50, middle, "Y", 16, 110), PNEUMATIC)
    asm.add(pusher, body, placement())
    rod = cylinder(0, -PUSHER_FRONT + 8, middle, "Y", 6, PUSHER_FRONT + 2)
    asm.add(pusher, asm.part("Pusher Rod 12", rod, STEEL), placement())
    plate = box(-25, -PUSHER_FRONT, FIXTURE_TOP + 8, 50, 10, 30)
    asm.add(pusher, asm.part("Pusher Plate", plate, STEEL), placement())
    return pusher


def _outfeed(asm: Assembly, revised: bool) -> tuple[TDF_Label, list[str]]:
    """The outfeed lift: a carriage on a fixed guide column, holding a short belt section along
    -Y. Drawn up. Returns it and the paths, inside it, of the drive shaft and pulley at the far
    end, where the motor is."""
    lift = asm.group("Outfeed Lift (SUB)")
    guide = box(60, -310, BASE, 30, 40, BELT_TOP + 20 - BASE)
    asm.add(lift, asm.part("Lift Guide 150", guide, ALUMINIUM), placement())
    carriage = box(45, -315, BELT_TOP - 68, 15, 50, 60)
    asm.add(lift, asm.part("Guide Carriage", carriage, STEEL), placement())
    if not revised:
        bracket = box(36, -305, BELT_TOP - 46, 9, 30, 30)
        asm.add(lift, asm.part("Carriage Bracket", bracket, ALUMINIUM), placement())

    section = asm.group("Outfeed Belt (SUB)")
    side = asm.part("Belt Frame 224", box(0, BELT_FAR - 12, BELT_TOP - 46, 6, 224, 40), ALUMINIUM)
    for x in (30, -36):
        asm.add(section, side, placement(x, 0, 0))
    shaft = asm.part("Pulley Shaft 85", cylinder(-40, 0, 0, "X", 5, 85), STEEL)
    pulley = asm.part("Belt Pulley 30", cylinder(-27, 0, 0, "X", PULLEY_R, 54), ALUMINIUM)
    drive = []
    for y in (BELT_NEAR, BELT_FAR):
        drive = [asm.add(section, part, placement(0, y, PULLEY_Z)) for part in (shaft, pulley)]
    long = BELT_NEAR - BELT_FAR
    strips = [box(-25, BELT_FAR, z, 50, long, 6) for z in (BELT_TOP - 6, PULLEY_Z - PULLEY_R)]
    asm.add(section, asm.part("Flat Belt 50", compound(*strips), DARK), placement())
    motor = cylinder(45, BELT_FAR, PULLEY_Z, "X", 20, 70)
    asm.add(section, asm.part("Belt Motor 40", motor, PNEUMATIC), placement())
    inside = asm.add(lift, section, placement())
    return lift, [f"{inside}/{path}" for path in drive]


def _guard(asm: Assembly, screw: TDF_Label, revised: bool) -> TDF_Label:
    """A fixed guard behind the gantry, screwed to the base plate."""
    guard = asm.group("Rear Guard (SUB)" if revised else "Guard (SUB)")
    panel = asm.part("Guard Panel 980", box(-640, 260, BASE, 980, 6, 680), GUARD_CLEAR)
    asm.add(guard, panel, placement())
    post = asm.part("Guard Post 40", box(-20, -20, 0, 40, 40, 700), ALUMINIUM)
    for x in (-660, 360):
        asm.add(guard, post, placement(x, 263, BASE))
        for along in (-30, 30):
            asm.add(guard, screw, placement(x + along, 263, BASE))
    return guard


def assemble(name: str = NAME, revised: bool = False) -> tuple[Assembly, TDF_Label, dict[str, Any]]:
    """The cell, and what its truth needs to know of how it was placed."""
    quiet()
    asm = Assembly()
    root = asm.group(name)
    screw_shape = compound(cylinder(0, 0, 0, "Z", 4, 4), cylinder(0, 0, -12, "Z", 2.5, 12))
    screw = asm.part(SCREW, screw_shape, DARK)

    base = asm.part("Base Plate 1100", box(-700, -440, 0, 1100, 740, BASE), STEEL)
    asm.add(root, base, placement())
    asm.add(root, _index_table(asm, screw), placement())

    housing = _housing(asm)
    housings = []
    for angle in REVISED_HOUSING_ANGLES if revised else HOUSING_ANGLES:
        x, y = _around(FIXTURE_R, angle)
        housings.append(asm.add(root, housing, placement(x, y, FIXTURE_TOP, rotate_z_deg=angle)))

    nest = cut(
        box(NEST_X - 30, -30, BASE, 60, 60, CAP_SEAT - BASE),
        cylinder(NEST_X, 0, CAP_SEAT - 10, "Z", 9.5, 11),
    )
    out = NEST_MOVED if revised else 0
    asm.add(root, asm.part("Infeed Nest", nest, FIXTURE_ORANGE), placement(out, 0, 0))
    cap = asm.add(root, _cap(asm), placement(NEST_X + out, 0, CAP_SEAT))
    if revised:
        sensor = cylinder(NEST_X + out - 80, 0, CAP_SEAT + 5, "X", 6, 45)
        asm.add(root, asm.part("Part Sensor M12", sensor, STEEL), placement())

    gantry, carriage_x = _gantry(asm, revised)
    asm.add(root, gantry, placement())
    asm.add(root, _swing_clamp(asm, revised), placement(*CLAMP_POST, 0))
    asm.add(root, _pusher(asm), placement())

    outfeed, drive = _outfeed(asm, revised)
    lift = asm.add(root, outfeed, placement())
    asm.add(root, _guard(asm, screw, revised), placement())
    drive = [f"{lift}/{path}" for path in drive]
    placed = {"housings": housings, "cap": cap, "carriage_x": carriage_x, "drive": drive}
    return asm, root, placed


def build() -> tuple[Assembly, TDF_Label, dict[str, Any]]:
    asm, root, placed = assemble()
    return asm, root, _truth(asm, root, **placed)


def _truth(
    asm: Assembly,
    root: TDF_Label,
    housings: list[str],
    cap: str,
    carriage_x: float,
    drive: list[str],
) -> dict[str, Any]:
    paths = asm.leaf_paths(root)

    gantry = "Gantry (SUB):1/"
    groups = {
        "table": paths_under(
            paths, "Index Table (SUB):1/", "Table Ring 340", "Fixture Plate 60", SCREW
        ),
        "carriage": paths_under(paths, f"{gantry}X Carriage (SUB):1/"),
        "lift": paths_under(paths, f"{gantry}Z Lift (SUB):1/"),
        "jaw1": [f"{gantry}Gripper Jaw 30:1"],
        "jaw2": [f"{gantry}Gripper Jaw 30:2"],
        "clamp": paths_under(paths, "Swing Clamp (SUB):1/", "Swing Arm 110", "Clamp Pad"),
        "pusher": paths_under(paths, "Pusher Unit (SUB):1/", "Pusher Rod 12", "Pusher Plate"),
        # The lift's carriage and everything on it, but for the drive pulley, which turns.
        "outfeedLift": [
            p
            for p in paths_under(paths, "Outfeed Lift (SUB):1/")
            if part_name(p) != "Lift Guide 150" and p not in drive
        ],
        "outfeedDrive": drive,
    }
    for n, housing in enumerate(housings, start=1):
        groups[f"housing{n}"] = paths_under(paths, f"{housing}/")
    groups["cap"] = [cap]
    moving = {p for group in groups.values() for p in group}
    groups = {"static": [p for p in paths if p not in moving], **groups}

    middle = FIXTURE_TOP + HOUSING / 2
    load, unload = _around(FIXTURE_R, LOAD_ANGLE), _around(FIXTURE_R, UNLOAD_ANGLE)
    on_belt = _around(PUSHED, UNLOAD_ANGLE)
    cap_middle = CAP_SEAT + 1  # the cap reaches from 8 mm under its seat to 10 mm over it
    motions = [
        {
            "group": "table",
            "name": "Index table",
            "type": "rotary",
            "axis": "+Z",
            "origin": [0, 0, TABLE_TOP],
            "angle": INDEX,
            "modelledAt": 0,
        },
        {
            "group": "carriage",
            "name": "Gantry carriage",
            "type": "linear",
            "axis": "+X",
            "stroke": CARRIAGE_STROKE,
            "modelledAt": carriage_x - NEST_X,
        },
        {
            "group": "lift",
            "name": "Gantry lift",
            "type": "linear",
            "axis": "+Z",
            "stroke": LIFT_STROKE,
            "modelledAt": LIFT_DRAWN,
            "on": "carriage",
        },
        {
            "group": "jaw1",
            "name": "Gripper jaw 1",
            "type": "linear",
            "axis": "-Y",
            "stroke": JAW_STROKE,
            "modelledAt": 0,
            "on": "lift",
        },
        {
            "group": "jaw2",
            "name": "Gripper jaw 2",
            "type": "linear",
            "axis": "+Y",
            "stroke": JAW_STROKE,
            "modelledAt": 0,
            "on": "lift",
        },
        {
            "group": "clamp",
            "name": "Swing clamp",
            "type": "rotary",
            "axis": "+Z",
            "origin": [*CLAMP_POST, BASE],
            "angle": CLAMP_ANGLE,
            "modelledAt": CLAMP_DRAWN,
        },
        {
            "group": "pusher",
            "name": "Pusher",
            "type": "linear",
            "axis": "-Y",
            "stroke": PUSHER_STROKE,
            "modelledAt": 0,
            "freeTravel": PUSHER_FREE,
            "carries": "pushes",
        },
        {
            "group": "outfeedLift",
            "name": "Outfeed lift",
            "type": "linear",
            "axis": "+Z",
            "stroke": OUTFEED_STROKE,
            "modelledAt": OUTFEED_DRAWN,
        },
        {
            "group": "outfeedDrive",
            "name": "Outfeed drive pulley",
            "type": "rotary",
            "axis": "X",
            "drive": {"at": [0, BELT_FAR, PULLEY_Z], "parts": drive},
            "on": "outfeedLift",
        },
    ]
    carried = [
        {"group": f"housing{n}", "heldBy": "table", "at": list(_around(FIXTURE_R, angle))}
        for n, angle in enumerate(HOUSING_ANGLES, start=1)
    ]
    carried.append({"group": "cap", "heldBy": None, "at": [NEST_X, 0]})
    return {
        "kind": "cell",
        "name": NAME,
        "units": "mm",
        "up": "+Z",
        "belts": [
            {
                "id": "outfeed",
                "name": "Outfeed belt",
                "direction": "-Y",
                "surface": BELT_TOP,
                "on": "outfeedLift",
                "parts": paths_under(paths, "Outfeed Lift (SUB):1/Outfeed Belt (SUB):1/"),
            }
        ],
        "groups": groups,
        "motions": motions,
        "carried": carried,
        "places": [
            {"name": "Infeed nest", "at": [NEST_X, 0, cap_middle]},
            {"name": "Load position", "at": [*load, middle]},
            {"name": "Unload position", "at": [*unload, middle]},
            {"name": "Outfeed belt", "at": [*on_belt, middle]},
        ],
        # One cycle: the gripper takes the cap from the nest and presses it onto the housing at
        # the load position, which then holds it. The table indexes that housing to the unload
        # position, where the pusher pushes it onto the outfeed belt. The outfeed lift lowers,
        # and the belt runs the part out of the machine.
        "cycle": {
            "cap": {"thing": "cap", "gripper": ["lift", "jaw1", "jaw2"], "endsOn": "housing1"},
            "pushed": "housing1",
            "outfeed": {"belt": "outfeed", "lift": "outfeedLift"},
        },
        "fasteners": [p for p in paths if part_name(p) in FASTENER_NAMES],
        "counts": {"leafInstances": len(paths), "uniqueParts": len({part_name(p) for p in paths})},
    }


def write(out_dir: Path) -> tuple[Path, Path]:
    """Write test-cell.step and test-cell.truth.json into `out_dir`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    asm, _, truth = build()
    step = out_dir / "test-cell.step"
    asm.write_step(step, program=Z_UP_PROGRAM)
    truth_path = out_dir / "test-cell.truth.json"
    truth_path.write_text(json.dumps(truth, indent=2) + "\n", encoding="utf-8", newline="\n")
    return step, truth_path
