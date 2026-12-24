"""Runs one job: `python -m kinemate_worker <job folder>`. See docs/worker.md."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

from .messages import JobError, keep_output_for_messages, say
from .peak_memory import peak_memory
from .pieces import cut_job
from .process import process_job
from .scan import scan_job
from .shapes import shape_problem


def _hello(_: dict[str, Any]) -> None:
    """Does nothing, for checking the plumbing."""


JOBS: dict[str, Callable[[dict[str, Any]], None]] = {
    "hello": _hello,
    "scan": scan_job,
    "process": process_job,
    "cut": cut_job,
}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="kinemate-worker",
        description="Run the job in a job folder's request.json, answering in JSON lines.",
    )
    parser.add_argument("folder", type=Path, help="the job folder that holds request.json")
    args = parser.parse_args(argv)
    keep_output_for_messages()
    request = json.loads((args.folder / "request.json").read_text(encoding="utf-8"))
    problem = shape_problem("WorkerRequest", request)
    if problem:
        # Only the helper writes request.json, so this is a bug. It ends without "done", and the
        # helper keeps this line in worker.log for Details.
        raise SystemExit(f"request.json doesn't fit WorkerRequest: {problem}")
    try:
        JOBS[request["job"]](request)
    except JobError as error:
        about = {} if error.part is None else {"part": error.part}
        say({"type": "error", "code": error.code, **about})
        return 1
    say({"type": "done", "peakMemory": peak_memory()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
