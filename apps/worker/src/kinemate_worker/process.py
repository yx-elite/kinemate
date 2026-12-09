"""The "process" job: reads the STEP file with OpenCascade, and writes the part list, parts.json,
and the raw 3D web file, raw.glb.

Reading takes two long OpenCascade calls that can't report how far they are, so the job only says
when each starts ("read", then "shapes"). The helper shows an estimate for them. Making triangles
and measuring the shapes loop in Python, so those steps send real counts. The helper then packs
raw.glb into the 3D files the browser opens.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .export_glb import write_raw_glb
from .mesh import mesh_shapes
from .messages import JobError, say, write_json
from .part_list import designs, part_list
from .scan import check_step
from .step_doc import read_step


def _count(done: int, total: int) -> None:
    say({"type": "count", "done": done, "total": total})


def process_job(request: dict[str, Any]) -> None:
    """Writes parts.json and raw.glb into the folder `request["out"]`."""
    step = Path(request["step"])
    out = Path(request["out"])
    with step.open("rb") as file:
        check_step(file.read(64))
    try:
        doc = read_step(step, lambda name: say({"type": "step", "step": name}))
    except ValueError as error:
        raise JobError("READ_FAILED", "OpenCascade couldn't read this STEP file.") from error

    found = designs(doc)
    say({"type": "step", "step": "triangles"})
    mesh_shapes(list(found.shapes.values()), _count)
    say({"type": "step", "step": "parts"})
    parts = part_list(found, _count, exact=False)
    if not parts["parts"]:
        raise JobError("NO_SOLIDS", "This STEP file has no solid parts Kinemate can show.")
    made_from = {"sha256": request["sha256"], "recipe": request["recipe"]}
    write_json(out / "parts.json", {"format": 1, **made_from, **parts})
    say({"type": "step", "step": "model"})
    write_raw_glb(doc, {part["path"] for part in parts["parts"]}, out / "raw.glb")
