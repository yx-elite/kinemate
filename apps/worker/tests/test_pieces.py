"""Piece by piece gives the same part list as reading the whole file at once."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from kinemate_worker.cut import find_links
from kinemate_worker.pieces import Branch, DesignTree, Piece, piece_parts, plan
from kinemate_worker.scan import Records, Usage, read_records, tree
from kinemate_worker.step_index import build_index
from schemas import check_shape
from worker_runs import make_line, process, run_worker

NEAR_MM = 0.01
# Small enough that the line's modules don't fit whole, so they are split one level deeper.
MOST = 450_000


def _cut(step: Path, job: Path, most: int) -> tuple[int, list[dict[str, Any]], dict | None]:
    request = {
        "format": 1,
        "job": "cut",
        "step": str(step),
        "sha256": "0" * 64,
        "recipe": 1,
        "most": most,
        "pieces": str(job / "pieces"),
        "out": str(job / "pieces.json"),
    }
    check_shape("WorkerRequest", request)
    code, messages = run_worker(job, request)
    found = job / "pieces.json"
    return code, messages, json.loads(found.read_text(encoding="utf-8")) if found.exists() else None


@pytest.fixture(scope="module")
def line(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    """The test line, read whole, and read piece by piece."""
    folder = tmp_path_factory.mktemp("line")
    step = make_line(folder) / "test-line.step"
    code, messages, whole = process(step, folder / "whole")
    assert code == 0, messages
    code, cut_messages, pieces = _cut(step, folder / "cut", MOST)
    assert code == 0, cut_messages
    assert pieces is not None
    read = []
    for number, piece in enumerate(pieces["pieces"]):
        code, messages, parts = process(
            Path(piece["step"]), folder / f"piece-{number}", parts=piece["parts"]
        )
        assert code == 0, messages
        read.append(parts)
    return {"step": step, "whole": whole, "pieces": pieces, "read": read, "messages": cut_messages}


def test_the_cut_job_counts_its_pieces_and_writes_a_list_that_fits_its_shape(
    line: dict[str, Any],
) -> None:
    pieces = line["pieces"]
    check_shape("PiecesFile", pieces)
    for message in line["messages"]:
        check_shape("WorkerMessage", message)
    counts = [(m["done"], m["total"]) for m in line["messages"] if m["type"] == "count"]
    total = len(pieces["pieces"])
    assert total > 2
    assert counts == [(done, total) for done in range(1, total + 1)]
    for piece in pieces["pieces"]:
        assert Path(piece["step"]).stat().st_size == piece["bytes"] <= MOST


def test_piece_by_piece_gives_the_same_parts_in_the_same_places_as_a_whole_read(
    line: dict[str, Any],
) -> None:
    whole = line["whole"]
    joined = [part for parts in line["read"] for part in parts["parts"]]
    assert sorted(part["path"] for part in joined) == sorted(
        part["path"] for part in whole["parts"]
    )
    skipped = [entry for parts in line["read"] for entry in parts["skipped"]]
    assert sorted(entry["path"] for entry in skipped) == sorted(
        entry["path"] for entry in whole["skipped"]
    )
    by_path = {part["path"]: part for part in whole["parts"]}
    for parts in line["read"]:
        for part in parts["parts"]:
            same = by_path[part["path"]]
            assert np.allclose(part["transform"], same["transform"], atol=NEAR_MM)
            assert np.allclose(part["box"], same["box"], atol=NEAR_MM)
            mine, theirs = parts["shapes"][part["shape"]], whole["shapes"][same["shape"]]
            assert (mine["name"], mine["colour"]) == (theirs["name"], theirs["colour"])
            assert mine["volume"] == pytest.approx(theirs["volume"], rel=1e-6)


def test_each_piece_draws_only_its_own_parts_in_its_raw_glb(
    line: dict[str, Any], tmp_path: Path
) -> None:
    pieces = line["pieces"]["pieces"]
    owned = [set(piece["parts"].values()) for piece in pieces]
    for number, parts in enumerate(line["read"]):
        assert {part["path"] for part in parts["parts"]} <= owned[number]
    assert sum(len(own) for own in owned) == len(set().union(*owned))


def test_a_branch_too_big_is_split_one_level_deeper(line: dict[str, Any], tmp_path: Path) -> None:
    step = line["step"]
    records = read_records(step)
    links = find_links(build_index(step, tmp_path / "index"), records)
    designs = DesignTree(records)
    whole_file = plan(links, designs, step.stat().st_size * 2)
    assert [len(piece.branches) for piece in whole_file] == [1]
    assert whole_file[0].branches[0].designs == tuple(designs.tops)
    split = plan(links, designs, MOST)
    depths = {len(branch.designs) for piece in split for branch in piece.branches}
    # The line's top holds the modules; each module holds parts. Too big at the top, so deeper.
    assert min(depths) >= 2
    assert max(depths) >= 3
    assert all(piece.size <= MOST for piece in split)


def test_a_part_too_big_for_any_piece_says_so(line: dict[str, Any], tmp_path: Path) -> None:
    code, messages, pieces = _cut(line["step"], tmp_path / "job", 1_000)
    assert code == 1
    assert messages[-1]["type"] == "error" and messages[-1]["code"] == "TOO_BIG"
    assert pieces is None


def test_a_part_renamed_in_its_cut_out_keeps_its_path_in_the_whole_file() -> None:
    # Two copies named "Box": the whole file calls the second one "Box #2", but its cut-out holds
    # only that copy, so there it is plain "Box".
    records = Records(
        products={10: "Top", 11: "Left", 12: "Right"},
        formations={20: 10, 21: 11, 22: 12},
        definitions={1: 20, 2: 21, 3: 22},
        usages=[Usage(100, "Box", 1, 2), Usage(101, "Box", 1, 3)],
        shaped={2, 3},
    )
    designs = DesignTree(records)
    whole = tree(records)
    assert piece_parts(designs, whole, Piece((Branch((1, 3)),), 0), {101}) == {
        "Top/Box": "Top/Box #2"
    }
    assert piece_parts(designs, whole, Piece((Branch((1, 2)),), 0), {100}) == {"Top/Box": "Top/Box"}
