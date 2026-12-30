"""Piece by piece gives the same part list as reading the whole file at once."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from kinemate_test_machines.cad import Assembly, box, placement, quiet, top_face
from kinemate_worker import cut as cutter
from kinemate_worker import pieces as piece_by_piece
from kinemate_worker import step_index
from kinemate_worker.cut import find_links
from kinemate_worker.export_glb import _split
from kinemate_worker.pieces import Branch, anchors, cut_job, piece_parts, plan
from kinemate_worker.scan import Records, Usage, read_records, scan, tree
from kinemate_worker.step_index import build_index
from schemas import check_shape
from worker_runs import cut, make_line, process

NEAR_MM = 0.01
# Small enough that the line's modules don't fit whole, so they are split one level deeper.
MOST = 450_000


@pytest.fixture(scope="module")
def line(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    """The test line, read whole, and read piece by piece."""
    folder = tmp_path_factory.mktemp("line")
    step = make_line(folder) / "test-line.step"
    code, messages, whole = process(step, folder / "whole")
    assert code == 0, messages
    code, cut_messages, pieces = cut(step, folder / "cut", MOST)
    assert code == 0, cut_messages
    assert pieces is not None
    return {
        "step": step,
        "folder": folder,
        "whole": whole,
        "pieces": pieces,
        "read": _read_pieces(pieces, folder),
        "messages": cut_messages,
    }


def _read_pieces(pieces: dict[str, Any], folder: Path) -> list[dict[str, Any]]:
    """The part list of each piece, read in a job folder of its own, such as "piece-0"."""
    read = []
    for number, piece in enumerate(pieces["pieces"]):
        code, messages, parts = process(
            Path(piece["step"]), folder / f"piece-{number}", parts=piece["parts"]
        )
        assert code == 0 and parts is not None, messages
        read.append(parts)
    return read


def test_the_cut_job_counts_its_pieces_and_writes_a_list_with_the_tree_that_fits_its_shape(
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
    # The helper joins the pieces' part lists in the order of this tree, without the scan's.
    assert pieces["nodes"] == scan(line["step"])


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


def test_each_piece_draws_only_its_own_parts_in_its_raw_glb(line: dict[str, Any]) -> None:
    pieces = line["pieces"]["pieces"]
    owned = [set(piece["parts"].values()) for piece in pieces]
    assert sum(len(own) for own in owned) == len(set().union(*owned))
    for number, parts in enumerate(line["read"]):
        gltf, _ = _split((line["folder"] / f"piece-{number}" / "raw.glb").read_bytes())
        drawn = [
            node["extras"]["part"] for node in gltf["nodes"] if "part" in node.get("extras", {})
        ]
        assert sorted(drawn) == sorted(part["path"] for part in parts["parts"])
        assert set(drawn) <= owned[number]


def test_a_branch_too_big_is_split_one_level_deeper(line: dict[str, Any], tmp_path: Path) -> None:
    step = line["step"]
    records = read_records(step)
    links = find_links(build_index(step, tmp_path / "index"), records)
    whole_file = plan(links, records, step.stat().st_size * 2)
    assert [len(piece.branches) for piece in whole_file] == [1]
    assert whole_file[0].branches[0].designs == tuple(records.tops)
    split = plan(links, records, MOST)
    depths = {len(branch.designs) for piece in split for branch in piece.branches}
    # The line's top holds the modules; each module holds parts. Too big at the top, so deeper.
    assert min(depths) >= 2
    assert max(depths) >= 3
    assert all(piece.size <= MOST for piece in split)


def test_a_part_too_big_for_any_piece_says_so(line: dict[str, Any], tmp_path: Path) -> None:
    code, messages, pieces = cut(line["step"], tmp_path / "job", 1_000)
    assert code == 1
    assert messages[-1]["type"] == "error" and messages[-1]["code"] == "TOO_BIG"
    assert pieces is None


def test_a_new_cut_recipe_never_reuses_a_cut_out_made_the_old_way(
    line: dict[str, Any], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def cut_out_keys(job: str) -> list[str]:
        out = tmp_path / f"{job}.json"
        request = {"step": str(line["step"]), "sha256": "0" * 64, "recipe": 1, "most": MOST}
        cut_job({**request, "pieces": str(tmp_path / "pieces"), "out": str(out)})
        return [piece["key"] for piece in json.loads(out.read_text(encoding="utf-8"))["pieces"]]

    old = cut_out_keys("old")
    monkeypatch.setattr(piece_by_piece, "CUT_RECIPE", piece_by_piece.CUT_RECIPE + 1)
    new = cut_out_keys("new")
    assert len(new) == len(old)
    assert set(new).isdisjoint(old)
    assert all((tmp_path / "pieces" / f"{key}.step").is_file() for key in new)


def test_what_the_cut_job_still_writes_stands_in_its_own_folder(
    line: dict[str, Any], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Two copies of Kinemate can cut the same file at once, into the same folder.
    pieces, job = tmp_path / "pieces", tmp_path / "job"
    job.mkdir()
    seen = []
    copy = cutter._copy

    def look(*args: Any) -> None:
        seen.append(([p for p in pieces.iterdir() if p.name[0] == "."], list(job.iterdir())))
        copy(*args)

    monkeypatch.setattr(cutter, "_copy", look)
    request = {"step": str(line["step"]), "sha256": "0" * 64, "recipe": 1, "most": MOST}
    cut_job({**request, "pieces": str(pieces), "out": str(job / "pieces.json")})
    assert seen and all(beside == [] and len(own) == 1 for beside, own in seen)
    assert [file.name for file in job.iterdir()] == ["pieces.json"]


def test_a_cut_out_that_fails_to_write_leaves_nothing_behind(
    line: dict[str, Any], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    step = line["step"]
    records = read_records(step)
    links = find_links(build_index(step, tmp_path / "index"), records)
    found = cutter.cut(links, *anchors(records, (Branch((records.tops[0],)),)))
    out = tmp_path / "pieces"
    out.mkdir()

    def disk_full(*_: object) -> None:
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(cutter, "_copy", disk_full)
    with pytest.raises(OSError):
        cutter.write_cut(links, found, out / "piece.step")
    assert list(out.iterdir()) == []
    assert not (tmp_path / "index" / "piece.step").exists()


def _parts(records: Records, *branches: Branch) -> dict[str, str]:
    """The parts of the piece that holds these branches."""
    return piece_parts(records, tree(records), *anchors(records, branches))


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
    assert _parts(records, Branch((1, 3))) == {"Top/Box": "Top/Box #2"}
    assert _parts(records, Branch((1, 2))) == {"Top/Box": "Top/Box"}


def test_each_of_two_loose_top_parts_keeps_its_own_path() -> None:
    # Two parts with no assembly around them, so both are tops.
    records = Records(
        products={10: "P1", 11: "P2"},
        formations={20: 10, 21: 11},
        definitions={1: 20, 2: 21},
        usages=[],
        shaped={1, 2},
    )
    assert _parts(records, Branch((1,))) == {"P1": "P1"}
    assert _parts(records, Branch((2,))) == {"P2": "P2"}
    assert _parts(records, Branch((1,)), Branch((2,))) == {"P1": "P1", "P2": "P2"}


def test_a_design_outside_the_piece_never_renames_or_drops_its_parts() -> None:
    # The top "Line" holds A and B. B holds a part also called "Line", which comes first in the
    # file. The piece that keeps A holds no B, so its cut-out has one "Line": the top.
    records = Records(
        products={1: "Line", 2: "A", 3: "B", 4: "Leg"},
        formations={11: 1, 12: 2, 13: 3, 14: 4, 15: 1},
        definitions={29: 15, 30: 11, 31: 12, 32: 13, 34: 14},
        usages=[
            Usage(100, "A:1", 30, 31),
            Usage(101, "B:1", 30, 32),
            Usage(102, "Line:1", 32, 29),
            Usage(103, "Leg:1", 31, 34),
        ],
        shaped={29, 34},
    )
    assert _parts(records, Branch((30, 31))) == {"Line/A:1/Leg:1": "Line/A:1/Leg:1"}
    assert _parts(records, Branch((30, 32))) == {"Line/B:1/Line:1": "Line/B:1/Line:1"}


def _machine_with_a_surface(folder: Path) -> Path:
    """A machine of two sub-assemblies: a frame of plates, and markings that hold only a flat
    surface, as a floor marking or a label comes out of a design program."""
    quiet()
    machine = Assembly()
    top = machine.group("Marked Machine")
    frame = machine.group("Frame (SUB)")
    for number in range(6):
        plate = machine.part(f"Plate {number}", box(0, 0, 0, 400 + 10 * number, 20, 300), STEEL)
        machine.add(frame, plate, placement(0, 30 * number, 0))
    markings = machine.group("Markings (SUB)")
    marking = machine.part("Floor Marking", top_face(box(0, 0, 0, 500, 1, 500)), STEEL)
    machine.add(markings, marking, placement(0, 0, 600))
    machine.add(top, frame, placement())
    machine.add(top, markings, placement())
    step = folder / "marked.step"
    machine.write_step(step)
    return step


STEEL = (0.70, 0.71, 0.73)
MARKING = "Marked Machine/Markings (SUB):1/Floor Marking:1"


def test_a_piece_with_no_solid_part_leaves_its_parts_out_and_the_others_are_still_read(
    tmp_path: Path,
) -> None:
    step = _machine_with_a_surface(tmp_path)
    code, _, whole = process(step, tmp_path / "whole")
    assert code == 0 and whole is not None
    assert [entry["path"] for entry in whole["skipped"]] == [MARKING]
    # Just too small for the whole file, so the frame and the markings each get a piece.
    code, messages, pieces = cut(step, tmp_path / "cut", step.stat().st_size - 1_000)
    assert code == 0 and pieces is not None, messages
    assert [sorted(set(piece["parts"].values())) for piece in pieces["pieces"]][1] == [MARKING]
    read = []
    for number, piece in enumerate(pieces["pieces"]):
        job = tmp_path / f"piece-{number}"
        code, messages, parts = process(Path(piece["step"]), job, parts=piece["parts"])
        assert code == 0 and parts is not None, messages
        check_shape("PartsFile", parts)
        # A piece that draws nothing writes no 3D file.
        assert (job / "raw.glb").exists() == bool(parts["parts"])
        read.append(parts)
    assert sorted(part["path"] for parts in read for part in parts["parts"]) == sorted(
        part["path"] for part in whole["parts"]
    )
    assert read[1]["parts"] == []
    assert read[1]["skipped"] == whole["skipped"]


def _two_stations_with_the_same_big_unit(folder: Path) -> Path:
    """A machine of two stations. Each holds the same unit, too big for one piece, so the unit is
    split into its thirds, and a piece can hold a third of each station's."""
    quiet()
    machine = Assembly()
    top = machine.group("Machine")
    unit = machine.group("Unit (SUB)")
    for number in range(3):
        third = machine.group(f"Third {number} (SUB)")
        for row in range(8):
            shape = box(0, 0, 0, 100 + row, 20, 30 + number)
            plate = machine.part(f"Plate {number}-{row}", shape, STEEL)
            machine.add(third, plate, placement(0, 30 * row, 100 * number))
        machine.add(unit, third, placement())
    for number, name in enumerate(("Station A (SUB)", "Station B (SUB)")):
        station = machine.group(name)
        machine.add(station, unit, placement())
        machine.add(top, station, placement(500 * number))
    step = folder / "stations.step"
    machine.write_step(step)
    return step


def test_a_sub_assembly_used_twice_and_split_has_each_part_once(tmp_path: Path) -> None:
    step = _two_stations_with_the_same_big_unit(tmp_path)
    code, messages, pieces = cut(step, tmp_path / "cut", int(step.stat().st_size * 0.8))
    assert code == 0 and pieces is not None, messages
    assert len(pieces["pieces"]) > 1
    read = [part["path"] for parts in _read_pieces(pieces, tmp_path) for part in parts["parts"]]
    assert sorted(read) == sorted(n["path"] for n in scan(step) if n["kind"] == "part")


# A note as a person or a script can leave between the records: with an apostrophe, a semicolon and
# what looks like a record, but is none.
NOTE = "/* the builder's note; was #5=OLD('old',(#6)); */"


def test_a_file_with_notes_between_its_records_is_cut_like_one_without(tmp_path: Path) -> None:
    step = _two_stations_with_the_same_big_unit(tmp_path)
    noted = tmp_path / "noted.step"
    text = step.read_text(encoding="ascii")
    head, records = text.split("DATA;\n", 1)
    noted.write_text(f"{head}DATA;\n{NOTE}\n" + records.replace(";\n", f";\n{NOTE}\n"), "ascii")
    code, _, whole = process(noted, tmp_path / "whole")
    assert code == 0 and whole is not None

    code, messages, pieces = cut(noted, tmp_path / "cut", int(noted.stat().st_size * 0.8))
    assert code == 0 and pieces is not None, messages
    assert len(pieces["pieces"]) > 1
    assert _colours(*_read_pieces(pieces, tmp_path)) == _colours(whole)


def _colours(*lists: dict[str, Any]) -> list[tuple[str, list[float]]]:
    """Every part of these part lists, by its path, with its colour."""
    return sorted(
        (part["path"], parts["shapes"][part["shape"]]["colour"])
        for parts in lists
        for part in parts["parts"]
    )


@pytest.mark.parametrize("size", [64, 1_000, step_index.PIECE])
def test_a_note_never_counts_as_a_record_or_a_link_also_when_it_is_cut_in_two(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, size: int
) -> None:
    monkeypatch.setattr(step_index, "PIECE", size)
    records = ["#1=A('it''s /* no note */',#2);", "#2=B('');", "#3=C('',(#1,#2));"]
    found = []
    for name, between in (("plain", "\n"), ("noted", f"\n{NOTE}\n")):
        step = tmp_path / f"{name}.step"
        body = between.join(["DATA;", *records, "ENDSEC;"])
        step.write_text(f"ISO-10303-21;\nHEADER;\nENDSEC;\n{body}\n", encoding="ascii")
        index = build_index(step, tmp_path / name)
        # A list of colours, such as #3, is cut to the parts of a piece, so it must be known as one.
        lists = find_links(index, Records({}, {}, {}, [], set())).lists
        found.append((index.numbers.tolist(), index.links.tolist(), index.targets.tolist(), lists))
    assert found[0] == ([1, 2, 3], [0, 1, 1, 3], [1, 0, 1], {2: records[2].encode()})
    assert found[1] == found[0]


def test_a_whole_file_with_no_solid_part_still_says_so(tmp_path: Path) -> None:
    quiet()
    machine = Assembly()
    top = machine.group("Only Markings")
    marking = machine.part("Floor Marking", top_face(box(0, 0, 0, 500, 1, 500)), STEEL)
    machine.add(top, marking, placement())
    step = tmp_path / "markings.step"
    machine.write_step(step)
    code, messages, parts = process(step, tmp_path / "job")
    assert code == 1 and parts is None
    assert messages[-1]["type"] == "error" and messages[-1]["code"] == "NO_SOLIDS"
