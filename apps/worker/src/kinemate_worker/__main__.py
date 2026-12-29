"""Runs one job: `python -m kinemate_worker <job folder>`. See docs/worker.md."""

from __future__ import annotations

import argparse
import errno
import json
import sys
import traceback
from collections.abc import Callable
from pathlib import Path
from typing import Any

from .messages import JobError, keep_output_for_messages, say
from .peak_memory import peak_memory
from .shapes import shape_problem

# Each job loads its own code when it runs: OpenCascade takes over half a second to load, and only
# `process` needs it. The engineer waits for `scan`, which reads the parts tree without it.


def _hello(_: dict[str, Any]) -> None:
    """Does nothing, for checking the plumbing."""


def _scan(request: dict[str, Any]) -> None:
    from .scan import scan_job

    scan_job(request)


def _process(request: dict[str, Any]) -> None:
    from .process import process_job

    process_job(request)


def _cut(request: dict[str, Any]) -> None:
    from .pieces import cut_job

    cut_job(request)


JOBS: dict[str, Callable[[dict[str, Any]], None]] = {
    "hello": _hello,
    "scan": _scan,
    "process": _process,
    "cut": _cut,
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
    except OSError as error:
        if error.errno not in (errno.ENOSPC, errno.EDQUOT):
            raise
        traceback.print_exc()
        say({"type": "error", "code": "DISK_FULL"})
        return 1
    say({"type": "done", "peakMemory": peak_memory()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
