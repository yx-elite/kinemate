"""The "process" job: reads the STEP file with OpenCascade, and writes the part list, parts.json,
and the raw 3D web file, raw.glb.

Reading takes two long OpenCascade calls that can't report how far they are, so the job only says
when each starts ("read", then "shapes"). The helper shows an estimate for them. Making triangles
and measuring the shapes loop in Python, so those steps send real counts. The helper then packs
raw.glb into the 3D files the browser opens.

A piece of a big file (see `pieces.py`) comes with `request["parts"]`: its own parts, each with
its path in the whole file. The job leaves out every other part and names its parts by those paths.
A piece with no solid part writes its part list and no raw.glb.

After reading the STEP, the job saves the fast reopen copy, `request["reopen"]`. When that copy is
already there, the job opens it instead of the STEP, in about a tenth of the time, and skips
"shapes": they are already built. A missing or broken copy falls back to the STEP.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from OCP.TDocStd import TDocStd_Document

from .export_glb import write_raw_glb
from .mesh import mesh_shapes
from .messages import JobError, say, write_json
from .part_list import designs, part_list
from .scan import check_step
from .step_doc import open_copy, read_step, save_copy


def _count(done: int, total: int) -> None:
    say({"type": "count", "done": done, "total": total})


def _read(step: Path) -> TDocStd_Document:
    with step.open("rb") as file:
        check_step(file.read(64))
    try:
        # After a broken copy this says "read" again, now for the STEP text, so the helper's
        # estimate starts again at the speed of reading it.
        return read_step(step, lambda name: say({"type": "step", "step": name}))
    except ValueError as error:
        raise JobError("READ_FAILED", "OpenCascade couldn't read this STEP file.") from error


def process_job(request: dict[str, Any]) -> None:
    """Writes parts.json and raw.glb into the folder `request["out"]`."""
    out = Path(request["out"])
    reopen = Path(request["reopen"])
    doc = None
    if reopen.is_file():
        say({"type": "step", "step": "read", "reopen": True})
        doc = open_copy(reopen)
    if doc is None:
        doc = _read(Path(request["step"]))
        save_copy(doc, reopen)

    found = designs(doc, request.get("parts"))
    say({"type": "step", "step": "triangles"})
    mesh_shapes(list(found.shapes.values()), _count)
    say({"type": "step", "step": "parts"})
    parts = part_list(found, _count, exact=False)
    piece = request.get("parts") is not None
    # A piece may hold no solid part, such as a sub-assembly of surfaces. Only the helper, which
    # joins the pieces, knows whether the whole file has none.
    if not parts["parts"] and not piece:
        raise JobError("NO_SOLIDS", "This STEP file has no solid parts Kinemate can show.")
    made_from = {"sha256": request["sha256"], "recipe": request["recipe"]}
    write_json(out / "parts.json", {"format": 1, **made_from, **parts})
    if not parts["parts"]:
        # Nothing to draw, and OpenCascade's writer fails on a document with no triangles.
        return
    say({"type": "step", "step": "model"})
    solid = {part["path"] for part in parts["parts"]}
    names = {own: path for own, path in found.names.items() if path in solid}
    write_raw_glb(doc, names, out / "raw.glb")
