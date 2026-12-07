"""A line that holds two modules, for testing how Kinemate finds a module inside a line.

It writes three STEP files: the conveyor module, a pick-and-place station module, and the line.
In the line, the conveyor sits twice: one copy is turned 90 degrees, with its cable tray 50 mm
longer. The station sits twice: once as a mirror image, as a left-hand copy. Every sub-assembly
in the line has a different name from its module file, and the line is written in inches.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt, gp_Trsf
from OCP.TDF import TDF_Label
from OCP.TopoDS import TopoDS_Shape

from . import conveyor
from .cad import Assembly, box, cut, cylinder, placement, quiet

STATION_NAME = "Test Pick and Place PP-200"
LINE_NAME = "Test Line TL-1"
STEEL = (0.70, 0.71, 0.73)
ORANGE = (0.90, 0.50, 0.12)
BLUE = (0.20, 0.33, 0.58)

# The parts of the station, placed in its own coordinates. The arm reaches to +X only, so the
# station and its mirror image are different shapes.
STATION_PARTS: list[tuple[str, TopoDS_Shape, tuple[float, float, float]]] = [
    ("Base Plate 400", box(-200, 0, -150, 400, 20, 300), STEEL),
    ("Column 80", cut(box(-40, 20, -40, 80, 700, 80), box(-30, 20, -30, 60, 700, 60)), BLUE),
    ("Arm 450", box(-40, 720, -30, 490, 60, 60), BLUE),
    ("Slide Block", box(330, 650, -45, 90, 70, 90), ORANGE),
    ("Gripper Body", box(350, 560, -35, 50, 90, 70), STEEL),
    ("Finger Left", box(355, 500, -30, 15, 60, 20), STEEL),
    ("Finger Right", box(385, 500, 10, 15, 60, 20), STEEL),
    ("Proximity Sensor M12", cylinder(120, 20, 100, "Y", 6, 40), ORANGE),
    ("Cable Chain", box(-30, 790, 10, 300, 25, 40), STEEL),
]

# Where each module copy sits in the line. Rotation turns about Y, then the copy is moved.
CONVEYORS = [
    {"name": "Infeed Belt", "shift": (0, 0, 0), "turn": 0, "trayLength": conveyor.TRAY_LENGTH},
    {
        "name": "Outfeed Belt rev B",
        "shift": (2600, 0, 2400),
        "turn": 90,
        "trayLength": conveyor.TRAY_LENGTH + 50,
    },
]
STATIONS = [
    {"name": "Loader RH", "shift": (2200, 0, 0), "mirrored": False},
    {"name": "Loader LH", "shift": (-2200, 0, 0), "mirrored": True},
]


def build_station(asm: Assembly, name: str, mirrored: bool = False) -> TDF_Label:
    """The station. A mirrored one has mirrored solids, as design programs save mirrored parts."""
    root = asm.group(name)
    for part_name, shape, color in STATION_PARTS:
        asm.add(
            root, asm.part(part_name, _mirror(shape) if mirrored else shape, color), placement()
        )
    return root


def _mirror(shape: TopoDS_Shape) -> TopoDS_Shape:
    """The mirror image across the YZ plane, so +X becomes -X."""
    mirror = gp_Trsf()
    mirror.SetMirror(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(1, 0, 0)))
    return BRepBuilderAPI_Transform(shape, mirror, True).Shape()


def build_line() -> Assembly:
    quiet()
    asm = Assembly()
    root = asm.group(LINE_NAME)
    floor = asm.part("Floor Beam 6000", box(-3000, -60, -300, 6000, 60, 3600), STEEL)
    asm.add(root, floor, placement())
    for copy in CONVEYORS:
        _, unit, _ = conveyor.build(asm, copy["name"], copy["trayLength"])
        asm.add(root, unit, placement(*copy["shift"], rotate_y_deg=copy["turn"]))
    for copy in STATIONS:
        asm.add(root, build_station(asm, copy["name"], copy["mirrored"]), placement(*copy["shift"]))
    return asm


def truth() -> dict[str, Any]:
    return {
        "line": LINE_NAME,
        "units": "inch",
        "modules": {
            "conveyor": {
                "file": "test-line-conveyor.step",
                "copies": [
                    {
                        "shift": list(copy["shift"]),
                        "turnY": copy["turn"],
                        "mirrored": False,
                        "changedParts": (
                            [conveyor.TRAY] if copy["trayLength"] != conveyor.TRAY_LENGTH else []
                        ),
                    }
                    for copy in CONVEYORS
                ],
            },
            "station": {
                "file": "test-line-station.step",
                "copies": [
                    {
                        "shift": list(copy["shift"]),
                        "turnY": 0,
                        "mirrored": copy["mirrored"],
                        "changedParts": [],
                    }
                    for copy in STATIONS
                ],
            },
        },
        "partsInNoModule": ["Floor Beam 6000"],
    }


def write(out_dir: Path) -> tuple[Path, ...]:
    """Write the two module STEP files, the line STEP file and the truth file into `out_dir`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    module, _, _ = conveyor.build()
    station = Assembly()
    build_station(station, STATION_NAME)
    files = {
        "test-line-conveyor.step": (module, "MM"),
        "test-line-station.step": (station, "MM"),
        "test-line.step": (build_line(), "INCH"),
    }
    paths = []
    for name, (asm, unit) in files.items():
        asm.write_step(out_dir / name, unit)
        paths.append(out_dir / name)
    truth_path = out_dir / "test-line.truth.json"
    truth_path.write_text(json.dumps(truth(), indent=2) + "\n", encoding="utf-8", newline="\n")
    return (*paths, truth_path)
