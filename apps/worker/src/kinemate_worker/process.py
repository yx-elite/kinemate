"""The "process" job: reads the STEP file with OpenCascade and writes the part list, parts.json.

Reading takes two long OpenCascade calls that can't report how far they are, so the job only says
when each starts ("read", then "shapes"). The helper shows an estimate for them. Measuring the
shapes loops in Python, so the "parts" step sends real counts.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .messages import JobError, say, write_json
from .part_list import part_list
from .scan import check_step
from .step_doc import read_step


def process_job(request: dict[str, Any]) -> None:
    """Writes parts.json into the folder `request["out"]`."""
    step = Path(request["step"])
    with step.open("rb") as file:
        check_step(file.read(64))
    try:
        doc = read_step(step, lambda name: say({"type": "step", "step": name}))
    except ValueError as error:
        raise JobError("READ_FAILED", "OpenCascade couldn't read this STEP file.") from error

    say({"type": "step", "step": "parts"})
    parts = part_list(doc, lambda done, total: say({"type": "count", "done": done, "total": total}))
    if not parts["parts"]:
        raise JobError("NO_SOLIDS", "This STEP file has no solid parts Kinemate can show.")
    made_from = {"sha256": request["sha256"], "recipe": request["recipe"]}
    write_json(Path(request["out"]) / "parts.json", {"format": 1, **made_from, **parts})
