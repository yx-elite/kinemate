"""Find each module of the test line in the line, and check every copy against the truth file."""

from __future__ import annotations

import json
import math
from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest
from kinemate_test_machines import line
from kinemate_worker.find_module import Placement, find_module
from kinemate_worker.step_parts import Fingerprint, Part, read_parts


@pytest.fixture(scope="session")
def files(tmp_path_factory: pytest.TempPathFactory) -> Path:
    folder = tmp_path_factory.mktemp("line")
    line.write(folder)
    return folder


@pytest.fixture(scope="session")
def truth(files: Path) -> dict:
    return json.loads((files / "test-line.truth.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def line_parts(files: Path) -> list[Part]:
    return read_parts(files / "test-line.step").parts


def _expected_rotation(turn_y: float, mirrored: bool) -> np.ndarray:
    c, s = math.cos(math.radians(turn_y)), math.sin(math.radians(turn_y))
    turn = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return turn @ np.diag([-1, 1, 1]) if mirrored else turn


def _leaf(path: str) -> str:
    return path.rsplit("/", 1)[-1].rsplit(":", 1)[0]


def _by_shift(placements: list[Placement]) -> dict[tuple[float, ...], Placement]:
    return {
        tuple(round(float(v), 1) for v in placement.shift): placement for placement in placements
    }


@pytest.mark.parametrize("module", ["conveyor", "station"])
def test_finds_every_copy_where_the_truth_says(
    files: Path, truth: dict, line_parts: list[Part], module: str
) -> None:
    expected = truth["modules"][module]
    parts = read_parts(files / expected["file"]).parts
    found = _by_shift(find_module(parts, line_parts))

    assert set(found) == {tuple(float(v) for v in copy["shift"]) for copy in expected["copies"]}
    for copy in expected["copies"]:
        placement = found[tuple(float(v) for v in copy["shift"])]
        np.testing.assert_allclose(placement.shift, copy["shift"], atol=0.01)
        np.testing.assert_allclose(
            placement.rotation, _expected_rotation(copy["turnY"], copy["mirrored"]), atol=1e-6
        )
        assert placement.mirrored == copy["mirrored"]
        assert sorted(_leaf(path) for path in placement.unmatched) == copy["changedParts"]


def test_never_counts_a_part_outside_the_modules(
    files: Path, truth: dict, line_parts: list[Part]
) -> None:
    matched = set()
    for module in truth["modules"].values():
        for placement in find_module(read_parts(files / module["file"]).parts, line_parts):
            matched.update(placement.matched.values())
    loose = {_leaf(part.path) for part in line_parts if part.path not in matched}
    # A changed part has no twin in its module, so it is in no module either.
    changed = {
        name
        for module in truth["modules"].values()
        for copy in module["copies"]
        for name in copy["changedParts"]
    }
    assert loose == set(truth["partsInNoModule"]) | changed


def test_names_change_nothing(files: Path, truth: dict, line_parts: list[Part]) -> None:
    """Renamed parts and files must still be found: the finder only looks at shapes."""
    module = read_parts(files / truth["modules"]["conveyor"]["file"]).parts
    nameless = [replace(part, path=f"part {n}", name="") for n, part in enumerate(module)]
    with_names = find_module(module, line_parts)
    without = find_module(nameless, line_parts)
    assert [len(p.matched) for p in without] == [len(p.matched) for p in with_names]
    for a, b in zip(with_names, without, strict=True):
        np.testing.assert_allclose(a.shift, b.shift, atol=1e-9)


def test_a_turned_part_keeps_its_fingerprint(line_parts: list[Part]) -> None:
    pulleys = [part for part in line_parts if part.name == "Timing Pulley 80"]
    # The second conveyor is turned 90 degrees and saved in inches, yet its pulleys match.
    assert len(pulleys) == 16
    assert all(pulleys[0].fingerprint.matches(part.fingerprint) for part in pulleys)


def test_a_symmetric_module_is_never_called_mirrored() -> None:
    """Its mirror image fits as well as the module itself, so the plain placement must win."""

    def part(n: int, x: float, y: float, z: float, size: float) -> Part:
        fingerprint = Fingerprint(size, size, (size, size * 2, size * 3))
        return Part(f"part {n}", "", fingerprint, np.array([x, y, z]))

    # Left and right are mirror images across x = 0.
    module = [
        part(0, 100, 0, 0, 10),
        part(1, -100, 0, 0, 10),
        part(2, 50, 80, 0, 20),
        part(3, -50, 80, 0, 20),
        part(4, 0, 40, 60, 30),
        part(5, 0, -40, 30, 40),
    ]
    shift = np.array([1000.0, 0, 500])
    line_parts = [replace(p, path=f"line {p.path}", center=p.center + shift) for p in module]

    [placement] = find_module(module, line_parts)
    assert not placement.mirrored
    np.testing.assert_allclose(placement.rotation, np.eye(3), atol=1e-9)
    np.testing.assert_allclose(placement.shift, shift, atol=1e-9)
