"""The quick scan gives the same tree as the full read with OpenCascade."""

from __future__ import annotations

import time
from pathlib import Path

import pytest
from kinemate_worker import scan as scan_module
from kinemate_worker.scan import scan
from kinemate_worker.step_doc import read_step, walk
from kinemate_worker.step_parts import read_parts
from kinemate_worker.tree_paths import TreePaths
from worker_runs import make_conveyor, make_line


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict]:
    return make_conveyor(tmp_path_factory.mktemp("conveyor"))


@pytest.fixture(scope="module")
def line(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return make_line(tmp_path_factory.mktemp("line")) / "test-line.step"


# A product with no shape, such as a linked drawing. It sits in nothing, like a top assembly.
DOCUMENT = (
    "#9000001=PRODUCT_DEFINITION_CONTEXT('digital document',#9000004,'');\n"
    "#9000002=PRODUCT('DOC-1','Assembly drawing','',(#9000005));\n"
    "#9000003=PRODUCT_DEFINITION_FORMATION('A','',#9000002);\n"
    "#9000006=PRODUCT_DEFINITION('digital','',#9000003,#9000001);\n"
    "#9000004=APPLICATION_CONTEXT('document');\n"
    "#9000005=PRODUCT_CONTEXT('',#9000004,'');\n"
)


@pytest.fixture(scope="module")
def conveyor_with_a_drawing(conveyor: tuple[Path, dict]) -> Path:
    step, _ = conveyor
    # As bytes: the conveyor writes one name the old way, in CP1252.
    data = step.read_bytes()
    at = data.rindex(b"ENDSEC;")
    path = step.with_name("with-a-drawing.step")
    path.write_bytes(data[:at] + DOCUMENT.encode("ascii") + data[at:])
    return path


def _tree(nodes: list[dict]) -> list[tuple[str, str | None, str]]:
    return [(node["path"], node["parent"], node["kind"]) for node in nodes]


def _opencascade_tree(step: Path) -> list[tuple[str, str | None, str]]:
    kinds = {True: "assembly", False: "part"}
    return [(node.path, node.parent, kinds[node.is_assembly]) for node in walk(read_step(step))]


@pytest.mark.parametrize("machine", ["conveyor", "line", "conveyor_with_a_drawing"])
def test_paths_equal_opencascade_one_for_one(request: pytest.FixtureRequest, machine: str) -> None:
    found = request.getfixturevalue(machine)
    step = found[0] if isinstance(found, tuple) else found
    assert _tree(scan(step)) == _opencascade_tree(step)


def test_counts_every_placed_part(conveyor: tuple[Path, dict]) -> None:
    step, truth = conveyor
    nodes = scan(step)
    parts = [node for node in nodes if node["kind"] == "part"]
    assert len(parts) == truth["counts"]["leafInstances"]
    # The truth file names paths below the top assembly.
    top = nodes[0]["path"]
    assert {node["path"].removeprefix(f"{top}/") for node in parts} == {
        path for group in truth["groups"].values() for path in group
    }


def test_copies_of_one_part_share_its_design(conveyor: tuple[Path, dict]) -> None:
    step, truth = conveyor
    nodes = scan(step)
    names: dict[str, set[str]] = {}
    for node in nodes:
        names.setdefault(node["design"], set()).add(node["name"].rsplit(":", 1)[0])
    assert all(len(shared) == 1 for shared in names.values())
    pallets = {node["design"] for node in nodes if node["name"].startswith("Pallet (SUB):")}
    assert len(pallets) == 1
    plates = [node for node in nodes if node["name"].startswith("Pallet Plate 320:")]
    assert len(plates) == len(truth["pallets"])
    assert len({node["design"] for node in plates}) == 1


def test_names_outside_english_and_with_a_semicolon_come_through(
    conveyor: tuple[Path, dict],
) -> None:
    step, truth = conveyor
    names = {node["name"].rsplit(":", 1)[0] for node in scan(step)}
    assert set(truth["specialNames"]) <= names


def test_the_line_in_inches_gives_the_same_tree_as_its_parts(line: Path) -> None:
    parts = read_parts(line)
    scanned = {node["path"] for node in scan(line) if node["kind"] == "part"}
    assert scanned == {part.path for part in parts.parts} | set(parts.skipped)


def test_small_pieces_give_the_same_tree(
    conveyor: tuple[Path, dict], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Records cut in two between pieces are read whole."""
    step, _ = conveyor
    whole = scan(step)
    for size in (997, 4096):
        monkeypatch.setattr(scan_module, "PIECE", size)
        assert scan(step) == whole


@pytest.mark.parametrize(
    ("text", "letters"),
    [
        (b"Plain", "utf-8"),
        ("Förderband 输送带".encode(), "utf-8"),
        ("Timing Belt \u2013 Förderband".encode("cp1252"), "cp1252"),
    ],
)
def test_reads_raw_letters_as_utf8_or_else_cp1252(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, text: bytes, letters: str
) -> None:
    """One letter set for the whole file, also when a UTF-8 letter is cut between two pieces."""
    monkeypatch.setattr(scan_module, "PIECE", 3)
    step = tmp_path / "names.step"
    step.write_bytes(b"ISO-10303-21;" + text)
    assert scan_module.text_page(step) == letters


def test_reads_the_step_ways_of_writing_text(tmp_path: Path) -> None:
    names = {
        "caf\\X\\E9": "caf\u00e9",
        "\\X2\\4E2D6587\\X0\\ \\X4\\0001F600\\X0\\": "\u4e2d\u6587 \U0001f600",
        "it''s; \\\\ done": "it's; \\ done",
        "\\S\\i": "\u00e9",
        "two\r\nlines": "twolines",
        "   ": "the-id",
    }
    records = [
        "#1=PRODUCT_DEFINITION_CONTEXT('part definition',#2,'design');",
        "#3=PRODUCT('top','top','',(#2));",
        "#4=PRODUCT_DEFINITION_FORMATION('',$,#3);",
        "#5=PRODUCT_DEFINITION('design','',#4,#1);",
    ]
    for n, written in enumerate(names, start=1):
        product, formation, definition, usage = (10 * n + k for k in range(4))
        records += [
            f"#{product}=PRODUCT('p{n}','p{n}','',(#2));",
            f"#{formation}=PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE('',$,#{product},"
            ".NOT_KNOWN.);",
            f"#{definition}=PRODUCT_DEFINITION('design','',#{formation},#1);",
            f"#{usage}=NEXT_ASSEMBLY_USAGE_OCCURRENCE('the-id','{written}','',#5,#{definition},$);",
        ]
    step = tmp_path / "names.step"
    body = "\n".join(records)
    step.write_bytes(f"ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n{body}\nENDSEC;\n".encode())
    nodes = scan(step)
    assert [node["name"] for node in nodes] == ["top", *names.values()]


def test_a_record_that_never_closes_is_given_up_at_once(tmp_path: Path) -> None:
    """Such as a record cut off at the end of a piece, or one with a value the scan doesn't know.
    The time to give up grows with its length, never doubles with each value in it."""
    refs = ",".join(f"#{1_000_000 + n}" for n in range(30))
    records = [
        "#1=PRODUCT_DEFINITION_CONTEXT('part definition',#2,'design');",
        "#3=PRODUCT('top','top','',(#2));",
        "#4=PRODUCT_DEFINITION_FORMATION('',$,#3);",
        "#5=PRODUCT_DEFINITION('design','',#4,#1);",
        "#6=PRODUCT_DEFINITION_SHAPE('','',#5);",
        f"#7=PRODUCT('odd','odd','',({refs},X));",
        f"#8=PRODUCT('cut','cut','',(#{'1' * 40}",
    ]
    step = tmp_path / "cut.step"
    step.write_text(
        "ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n" + "\n".join(records), encoding="utf-8"
    )
    started = time.perf_counter()
    assert [node["name"] for node in scan(step)] == ["top"]
    assert time.perf_counter() - started < 1


def test_many_siblings_with_one_name_get_their_paths_quickly() -> None:
    paths = TreePaths()
    started = time.perf_counter()
    named = [paths.path("Rack", "Bolt") for _ in range(20_000)]
    assert time.perf_counter() - started < 1
    assert named[:3] == ["Rack/Bolt", "Rack/Bolt #2", "Rack/Bolt #3"]
    assert len(set(named)) == len(named)


def test_a_name_that_already_ends_in_a_copy_number_is_never_given_twice() -> None:
    paths = TreePaths()
    names = ["A", "A #2", "A", "A", "A #3"]
    assert [paths.path(None, name) for name in names] == ["A", "A #2", "A #3", "A #4", "A #3 #2"]


def test_a_copy_with_no_name_keeps_the_path_that_saved_motion_names() -> None:
    paths = TreePaths()
    assert [paths.path("Top", "") for _ in range(2)] == ["Top/", "Top/ #2"]


def test_a_slash_in_a_name_never_splits_its_path() -> None:
    paths = TreePaths()
    top = paths.path(None, "Top")
    guard = paths.path(top, "Guard")
    door = paths.path(top, "Guard/Door")
    assert door.split("/") == ["Top", "Guard\u2215Door"]
    assert not door.startswith(f"{guard}/")
