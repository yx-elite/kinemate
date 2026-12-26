"""The second revision of the test cell, for testing how Kinemate finds each part again after the
design changed.

The designer's changes, and nothing else:

- The infeed nest moved 30 mm out, with the cap in it.
- The swing clamp is drawn open: its arm and its pad are turned about the post.
- The lift plate is 10 mm taller. Its name didn't change.
- The gantry beam is 50 mm longer, and so is the size in its name: 850 is 900 now.
- The gripper jaws are in the lift's sub-assembly. They are still where they were.
- The guard has another name.
- The outfeed lift has no carriage bracket any more.
- A part sensor stands at the nest.
- The three housings were put in in another order, so each has another copy number.
- The machine's own name holds its revision.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from . import cell
from .cad import Z_UP_PROGRAM, paths_under

NAME = f"{cell.NAME} rev02"

JAWS = "Gripper Jaw 30"
GANTRY = "Gantry (SUB):1"
CLAMP = "Swing Clamp (SUB):1"
BEAM = f"{GANTRY}/Gantry Beam 850:1"
GUARD = "Guard (SUB):1"

# Where each thing with another path is now, by its path before. None is for one that is gone.
NEW_PATHS = {
    BEAM: f"{GANTRY}/Gantry Beam 900:1",
    f"{GANTRY}/{JAWS}:1": f"{GANTRY}/Z Lift (SUB):1/{JAWS}:1",
    f"{GANTRY}/{JAWS}:2": f"{GANTRY}/Z Lift (SUB):1/{JAWS}:2",
    GUARD: "Rear Guard (SUB):1",
    "Outfeed Lift (SUB):1/Carriage Bracket:1": None,
    **{
        f"Housing (SUB):{n}": f"Housing (SUB):{cell.REVISED_HOUSING_ANGLES.index(angle) + 1}"
        for n, angle in enumerate(cell.HOUSING_ANGLES, start=1)
    },
}


def _new_path(path: str) -> str | None:
    if path in NEW_PATHS:
        return NEW_PATHS[path]
    holder, cut, own = path.rpartition("/")
    return f"{_new_path(holder)}/{own}" if cut else path


def truth() -> dict[str, Any]:
    """What became of the first revision, by its paths. Nothing here was read back from a STEP."""
    asm, root, _ = cell.assemble()
    parts = asm.leaf_paths(root)
    above = [path.split("/")[:depth] for path in parts for depth in range(1, path.count("/") + 1)]
    assemblies = list(dict.fromkeys("/".join(names) for names in above))

    def swung(y: float) -> dict[str, Any]:
        """From closed to open, for a part whose centre is `y` from the post along Y."""
        return {"by": [y, -y, 0], "turned": True}

    out = {"by": [cell.NEST_MOVED, 0, 0], "turned": False}
    return {
        "kind": "revision",
        "name": NAME,
        "of": cell.NAME,
        "units": "mm",
        "up": "+Z",
        # Every part and every sub-assembly of the first revision, with its path in this one.
        "parts": {path: _new_path(path) for path in parts},
        "assemblies": {path: _new_path(path) for path in assemblies},
        "added": ["Part Sensor M12:1"],
        # How far the centre of each went, and whether it is turned.
        "moved": {
            "Infeed Nest:1": out,
            "Cap 28:1": out,
            f"{CLAMP}/Swing Arm 110:1": swung(-47),
            f"{CLAMP}/Clamp Pad:1": swung(-107),
        },
        "reshaped": [BEAM, f"{GANTRY}/Z Lift (SUB):1/Lift Plate:1"],
        "renamed": [BEAM, GUARD],
        "regrouped": paths_under(parts, f"{GANTRY}/{JAWS}"),
    }


def write(out_dir: Path) -> tuple[Path, Path]:
    """Write test-cell-rev02.step and test-cell-rev02.truth.json into `out_dir`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    asm, _, _ = cell.assemble(NAME, revised=True)
    step = out_dir / "test-cell-rev02.step"
    asm.write_step(step, program=Z_UP_PROGRAM)
    truth_path = out_dir / "test-cell-rev02.truth.json"
    truth_path.write_text(json.dumps(truth(), indent=2) + "\n", encoding="utf-8", newline="\n")
    return step, truth_path
