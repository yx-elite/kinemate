"""Test machines, and running the worker as the helper does."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

from kinemate_test_machines import conveyor, line


def make_conveyor(folder: Path) -> tuple[Path, dict[str, Any]]:
    """The test conveyor's STEP file and its truth file."""
    step, truth = conveyor.write(folder)
    return step, json.loads(truth.read_text(encoding="utf-8"))


def make_line(folder: Path) -> Path:
    """The folder that holds the test line's STEP files."""
    line.write(folder)
    return folder


def run_worker(folder: Path, request: dict[str, Any]) -> tuple[int, list[dict[str, Any]]]:
    """Runs `python -m kinemate_worker` on a job folder, as the helper does: its standard error goes
    into worker.log in the folder. Gives its exit code and its messages."""
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "request.json").write_text(json.dumps(request), encoding="utf-8")
    with (folder / "worker.log").open("w", encoding="utf-8") as log:
        done = subprocess.run(
            [sys.executable, "-m", "kinemate_worker", str(folder)],
            stdout=subprocess.PIPE,
            stderr=log,
            env={**os.environ, "PYTHONUTF8": "1"},
            text=True,
            encoding="utf-8",
            check=False,
        )
    return done.returncode, [json.loads(line) for line in done.stdout.splitlines()]
