"""Read both revisions of the cell back and check them against the truth of what changed."""

from __future__ import annotations

import json
from typing import Any

import pytest
from conftest import Leaf, Machine, read_machine
from kinemate_test_machines import cell_rev02


@pytest.fixture(scope="module")
def revised(tmp_path_factory: pytest.TempPathFactory) -> tuple[Machine, dict[str, Any]]:
    step, truth = cell_rev02.write(tmp_path_factory.mktemp("rev02"))
    return read_machine(step), json.loads(truth.read_text(encoding="utf-8"))


def _centre(leaf: Leaf) -> list[float]:
    return [(low + high) / 2 for low, high in zip(leaf.bbox[:3], leaf.bbox[3:], strict=True)]


def _size(leaf: Leaf) -> list[float]:
    return [round(high - low, 1) for low, high in zip(leaf.bbox[:3], leaf.bbox[3:], strict=True)]


def test_the_truth_names_every_part_of_both_revisions(
    cell_machine: Machine, revised: tuple[Machine, dict[str, Any]]
) -> None:
    machine, truth = revised
    assert (cell_machine.root, machine.root) == (truth["of"], truth["name"])
    assert set(truth["parts"]) == set(cell_machine.leaves)
    kept = [path for path in truth["parts"].values() if path]
    assert len(kept) == len(truth["parts"]) - 1, "one part is gone"
    assert sorted([*kept, *truth["added"]]) == sorted(machine.leaves)
    for old, new in truth["assemblies"].items():
        assert any(path.startswith(f"{old}/") for path in cell_machine.leaves)
        assert any(path.startswith(f"{new}/") for path in machine.leaves)


def test_only_what_the_truth_says_changed(
    cell_machine: Machine, revised: tuple[Machine, dict[str, Any]]
) -> None:
    machine, truth = revised
    for old, new in truth["parts"].items():
        if new is None:
            continue
        before, after = cell_machine.leaves[old], machine.leaves[new]
        moved = truth["moved"].get(old)
        assert (before.part != after.part) == (old in truth["renamed"]), old
        if old in truth["reshaped"]:
            assert _size(before) != _size(after), old
        elif moved is None:
            assert before.bbox == after.bbox, old
        else:
            went = [b - a for a, b in zip(_centre(before), _centre(after), strict=True)]
            assert went == pytest.approx(moved["by"], abs=0.05), old
            assert (_size(before) != _size(after)) == moved["turned"], old
