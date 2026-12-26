"""Machines built from code, for Kinemate's public tests."""

from __future__ import annotations

import argparse
from pathlib import Path

from . import cell, cell_rev02, conveyor, line, linkage

MACHINES = {
    "cell": cell.write,
    "cell-rev02": cell_rev02.write,
    "conveyor": conveyor.write,
    "line": line.write,
    "linkage": linkage.write,
}


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="kinemate-make-test-machine",
        description="Write a test machine's STEP file and its truth file.",
    )
    parser.add_argument("machine", choices=sorted(MACHINES))
    parser.add_argument(
        "--out", type=Path, default=Path(".cache/test-machines"), help="output folder"
    )
    args = parser.parse_args()
    for path in MACHINES[args.machine](args.out):
        print(path)
