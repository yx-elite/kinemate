"""The process job writes a part list that matches the test machines' truth files."""

from __future__ import annotations

import errno
import json
import struct
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from kinemate_test_machines.cad import Assembly, box, compound, placement, top_face
from kinemate_test_machines.conveyor import COVER_GREY, MOTOR_BLUE
from kinemate_worker.export_glb import _split, write_raw_glb
from kinemate_worker.mesh import mesh_shapes, triangle_count
from kinemate_worker.part_list import measure
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.gp import gp_Ax2, gp_Circ, gp_Dir, gp_Pnt
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDocStd import TDocStd_Document
from OCP.TopoDS import TopoDS_Shape
from schemas import check_shape
from worker_runs import make_conveyor, make_line, process, run_worker

# Exact shapes, not triangles, so places match to a hundredth of a millimetre.
NEAR_MM = 0.01


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> tuple[dict, list[dict], dict, dict]:
    folder = tmp_path_factory.mktemp("conveyor")
    step, truth = make_conveyor(folder)
    code, messages, parts = process(step, folder / "job")
    assert code == 0, messages
    assert parts is not None
    glb = (folder / "job" / "raw.glb").read_bytes()
    # The header says how long the whole file is.
    assert struct.unpack_from("<I", glb, 8)[0] == len(glb)
    return truth, messages, parts, _split(glb)[0]


def test_says_each_step_then_done_in_messages_that_fit_their_shape(
    conveyor: tuple[dict, list[dict], dict, dict],
) -> None:
    _, messages, parts, _ = conveyor
    for message in messages:
        check_shape("WorkerMessage", message)
    steps = [message["step"] for message in messages if message["type"] == "step"]
    assert steps == ["read", "shapes", "triangles", "parts", "model"]
    counts = [message for message in messages if message["type"] == "count"]
    assert counts[-1] == {
        "type": "count",
        "done": len(parts["shapes"]),
        "total": len(parts["shapes"]),
    }
    assert messages[-1]["type"] == "done"
    check_shape("PartsFile", parts)


def test_lists_every_placed_part_and_each_shape_once(
    conveyor: tuple[dict, list[dict], dict, dict],
) -> None:
    truth, _, parts, _ = conveyor
    assert len(parts["parts"]) == truth["counts"]["leafInstances"] - len(parts["skipped"])
    assert len(parts["shapes"]) == truth["counts"]["uniqueParts"]
    assert len({part["path"] for part in parts["parts"]}) == len(parts["parts"])


def test_each_pallet_sits_where_the_truth_file_says(
    conveyor: tuple[dict, list[dict], dict, dict],
) -> None:
    truth, _, parts, _ = conveyor
    by_path = {part["path"]: part for part in parts["parts"]}
    top = truth["name"]
    for pallet in truth["pallets"]:
        plate = by_path[f"{top}/{pallet['path']}/Pallet Plate 320:1"]
        transform = np.array(plate["transform"]).reshape(4, 4).T
        assert np.allclose(transform[:3, 3], [pallet["x"], pallet["y"], 0], atol=NEAR_MM)
        assert np.allclose([plate["center"][0], plate["center"][2]], [pallet["x"], 0], atol=NEAR_MM)
        low, high = np.array(plate["box"])
        assert low[1] == pytest.approx(pallet["y"], abs=NEAR_MM)
        assert np.all(low <= plate["center"]) and np.all(plate["center"] <= high)


def test_the_fasteners_of_the_truth_file_are_sure_and_no_other_part_is_one(
    conveyor: tuple[dict, list[dict], dict, dict],
) -> None:
    truth, _, parts, _ = conveyor
    found = {part["path"]: parts["shapes"][part["shape"]]["fastener"] for part in parts["parts"]}
    sure = {path for path, fastener in found.items() if fastener == "sure"}
    assert sure == {f"{truth['name']}/{path}" for path in truth["fasteners"]}
    assert all(fastener in ("sure", None) for fastener in found.values())


def test_the_raw_glb_holds_each_part_with_a_solid_shape_once(
    conveyor: tuple[dict, list[dict], dict, dict],
) -> None:
    _, _, parts, gltf = conveyor
    marked = [node["extras"]["part"] for node in gltf["nodes"] if "part" in node.get("extras", {})]
    assert sorted(marked) == sorted(part["path"] for part in parts["parts"])


def test_the_motor_cover_keeps_its_own_colour(
    conveyor: tuple[dict, list[dict], dict, dict],
) -> None:
    _, _, _, gltf = conveyor
    motors = [mesh for mesh in gltf["meshes"] if mesh.get("name", "").startswith("Gear Motor 90W")]
    assert motors
    for motor in motors:
        colours = {
            tuple(
                gltf["materials"][piece["material"]]["pbrMetallicRoughness"]["baseColorFactor"][:3]
            )
            for piece in motor["primitives"]
        }
        # glTF keeps colours in linear light, the STEP file in sRGB.
        expected = {
            tuple(_linear(value) for value in colour) for colour in (MOTOR_BLUE, COVER_GREY)
        }
        assert len(colours) == 2
        for found in colours:
            assert any(np.allclose(found, colour, atol=0.01) for colour in expected), found


def test_a_part_of_several_solids_has_the_colour_that_covers_the_most_of_it(tmp_path: Path) -> None:
    # Many programs give each solid of a part a colour, and the part as a whole none.
    blue, grey = (0.2, 0.3, 0.6), (0.7, 0.7, 0.7)
    asm = Assembly()
    top = asm.group("Top")
    lid, body, cover = (
        box(0, 0, 0, 30, 30, 30),
        box(50, 0, 0, 99, 99, 99),
        box(0, 50, 0, 30, 30, 30),
    )
    solids = [(lid, grey), (body, blue), (cover, grey)]
    asm.add(top, asm.part("Motor", compound(lid, body, cover), None, solids), placement())
    bare = compound(box(0, 0, 0, 30, 30, 30), box(50, 0, 0, 30, 30, 30))
    asm.add(top, asm.part("Bare", bare, None), placement(x=500))
    # One coloured face says nothing of the bare ones.
    block = box(0, 0, 0, 30, 30, 30)
    marked = asm.part("Marked", block, None, [(top_face(block), blue)])
    asm.add(top, marked, placement(x=900))
    asm.write_step(tmp_path / "motor.step")
    code, messages, parts = process(tmp_path / "motor.step", tmp_path / "job")
    assert code == 0, messages

    colours = {shape["name"]: shape["colour"] for shape in parts["shapes"].values()}
    assert colours == {"Motor": pytest.approx(blue, abs=0.01), "Bare": None, "Marked": None}


def test_the_raw_glb_leaves_out_loose_lines(tmp_path: Path) -> None:
    # A sketch of a line and a circle, placed before a block, as design programs leave in files.
    asm = Assembly()
    top = asm.group("Top")
    line = BRepBuilderAPI_MakeEdge(gp_Pnt(0, 0, 0), gp_Pnt(100, 0, 0)).Edge()
    circle = BRepBuilderAPI_MakeEdge(gp_Circ(gp_Ax2(gp_Pnt(0, 0, -50), gp_Dir(0, 0, 1)), 30)).Edge()
    asm.add(top, asm.part("Sketch", compound(line, circle), (0.1, 0.1, 0.1)), placement())
    asm.add(top, asm.part("Block", box(0, 0, 0, 10, 10, 10), (0.5, 0.5, 0.5)), placement())
    asm.write_step(tmp_path / "sketch.step")
    code, messages, _ = process(tmp_path / "sketch.step", tmp_path / "job")
    assert code == 0, messages
    gltf = _split((tmp_path / "job" / "raw.glb").read_bytes())[0]

    assert [piece.get("mode", 4) for mesh in gltf["meshes"] for piece in mesh["primitives"]] == [4]
    drawn = {
        node["name"]: gltf["meshes"][node["mesh"]]["name"]
        for node in gltf["nodes"]
        if "mesh" in node
    }
    assert drawn == {"Block:1": "Block"}


def test_things_with_no_name_at_the_top_get_one_that_is_the_same_everywhere(tmp_path: Path) -> None:
    # A machine and a loose part, both with no name in the file.
    asm = Assembly()
    machine = asm.group("TOP-A")
    asm.add(machine, asm.part("Block", box(0, 0, 0, 10, 10, 10), (0.5, 0.5, 0.5)), placement())
    asm.part("TOP-B", box(50, 0, 0, 20, 10, 10), (0.5, 0.5, 0.5))
    step = tmp_path / "nameless.step"
    asm.write_step(step)
    text = step.read_text(encoding="ascii")
    for name in ("TOP-A", "TOP-B"):
        assert text.count(f"PRODUCT('{name}','{name}'") == 1
        text = text.replace(f"PRODUCT('{name}','{name}'", "PRODUCT('',''")
    step.write_text(text, encoding="ascii")

    request = {"format": 1, "job": "scan", "step": str(step), "sha256": "0" * 64, "recipe": 1}
    out = tmp_path / "scan" / "tree.json"
    code, messages = run_worker(tmp_path / "scan", {**request, "out": str(out)})
    assert code == 0, messages
    tree = json.loads(out.read_text(encoding="utf-8"))
    check_shape("TreeFile", tree)
    assert [(node["path"], node["name"]) for node in tree["nodes"]] == [
        ("Unnamed", "Unnamed"),
        ("Unnamed/Block:1", "Block:1"),
        ("Unnamed #2", "Unnamed"),
    ]

    code, messages, parts = process(step, tmp_path / "job")
    assert code == 0 and parts is not None, messages
    check_shape("PartsFile", parts)
    assert [part["path"] for part in parts["parts"]] == ["Unnamed/Block:1", "Unnamed #2"]
    assert sorted(shape["name"] for shape in parts["shapes"].values()) == ["Block", "Unnamed"]
    nodes = _split((tmp_path / "job" / "raw.glb").read_bytes())[0]["nodes"]
    drawn = [node["extras"]["part"] for node in nodes if "part" in node.get("extras", {})]
    assert drawn == ["Unnamed/Block:1", "Unnamed #2"]


def _linear(srgb: float) -> float:
    return srgb / 12.92 if srgb <= 0.04045 else ((srgb + 0.055) / 1.055) ** 2.4


def test_the_line_in_inches_gives_a_part_list_in_mm(tmp_path: Path) -> None:
    folder = make_line(tmp_path)
    truth = json.loads((folder / "test-line.truth.json").read_text(encoding="utf-8"))
    module = truth["modules"]["conveyor"]
    _, _, conveyor_parts = process(folder / module["file"], tmp_path / "conveyor-job")
    code, _, line_parts = process(folder / "test-line.step", tmp_path / "line-job")
    assert code == 0
    assert conveyor_parts is not None and line_parts is not None
    assert line_parts["units"] == "mm"
    check_shape("PartsFile", line_parts)

    # The copy that is neither turned nor mirrored sits at its shift, so each of its parts lands on
    # a part of the line with the same volume, in mm, at the shifted place.
    plain = next(c for c in module["copies"] if c["turnY"] == 0 and not c["mirrored"])
    placed = [
        (line_parts["shapes"][part["shape"]]["volume"], np.array(part["center"]))
        for part in line_parts["parts"]
    ]
    for part in conveyor_parts["parts"]:
        volume = conveyor_parts["shapes"][part["shape"]]["volume"]
        center = np.array(part["center"]) + plain["shift"]
        assert any(
            abs(found - volume) <= 1e-6 * volume and np.linalg.norm(at - center) <= NEAR_MM
            for found, at in placed
        ), part["path"]


@pytest.mark.parametrize("exact", [True, False])
def test_a_solid_turned_inside_out_measures_like_the_solid(exact: bool) -> None:
    box = BRepPrimAPI_MakeBox(10.0, 20.0, 30.0).Shape()
    if not exact:
        mesh_shapes([box], lambda done, total: None)
    solid, inside_out = measure(box, exact), measure(box.Reversed(), exact)
    assert solid is not None and inside_out is not None
    assert inside_out.volume == pytest.approx(6000.0)
    assert inside_out.area == pytest.approx(solid.area)
    assert inside_out.moments == pytest.approx(solid.moments)
    assert np.allclose(inside_out.center, [5.0, 10.0, 15.0])


def test_making_triangles_passes_over_a_part_with_no_shape() -> None:
    box = BRepPrimAPI_MakeBox(10.0, 20.0, 30.0).Shape()
    counts: list[tuple[int, int]] = []
    mesh_shapes([TopoDS_Shape(), box], lambda done, total: counts.append((done, total)))
    assert triangle_count(box) > 0
    assert counts[-1] == (1, 1)


def test_a_file_that_is_not_step_says_why(tmp_path: Path) -> None:
    text = tmp_path / "notes.step"
    text.write_text("hello", encoding="utf-8")
    code, messages, parts = process(text, tmp_path / "job")
    assert code == 1
    assert messages[-1] == {"type": "error", "code": "NOT_STEP"}
    assert parts is None


@pytest.mark.parametrize("before", [b"\n \t\r\n" * 40, b"\xef\xbb\xbf", b"\xef\xbb\xbf\r\n"])
def test_reads_a_file_with_blank_lines_or_a_byte_order_mark_before_its_header(
    tmp_path: Path, before: bytes
) -> None:
    step, _ = make_conveyor(tmp_path)
    plain = step.read_bytes()
    step.write_bytes(before + plain)
    code, messages, parts = process(step, tmp_path / "job")
    assert code == 0, messages
    assert parts is not None and parts["parts"]
    # The copy OpenCascade read, without the mark, is gone again.
    assert not list(tmp_path.rglob(".*"))


def test_a_full_disk_says_so_where_opencascade_only_says_it_failed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def full(*_: Any, **__: Any) -> None:
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr("kinemate_worker.export_glb.tempfile.TemporaryFile", full)
    # A folder that isn't there makes the writer fail.
    document = TDocStd_Document(TCollection_ExtendedString("BinXCAF"))
    with pytest.raises(OSError, match="No space left"):
        write_raw_glb(document, {}, tmp_path / "missing" / "raw.glb")


def _steps(messages: list[dict[str, Any]]) -> list[str]:
    return [message["step"] for message in messages if message["type"] == "step"]


@pytest.fixture(scope="module")
def reopened(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    """The test conveyor processed twice: from the STEP, which saves the reopen copy, then from
    the copy."""
    folder = tmp_path_factory.mktemp("reopened")
    step, truth = make_conveyor(folder)
    copy = folder / "copies" / "reopen.xbf"
    _, _, first = process(step, folder / "first", copy)
    saved = copy.read_bytes()
    code, messages, again = process(step, folder / "again", copy)
    assert code == 0, messages
    return {
        "step": step,
        "truth": truth,
        "copy": copy,
        "saved": saved,
        "first": (first, _split((folder / "first" / "raw.glb").read_bytes())[0]),
        "again": (again, _split((folder / "again" / "raw.glb").read_bytes())[0], messages),
    }


def test_the_reopen_copy_gives_the_same_parts_names_colours_and_tree_as_the_step(
    reopened: dict[str, Any],
) -> None:
    first, first_gltf = reopened["first"]
    again, again_gltf, messages = reopened["again"]
    truth = reopened["truth"]
    # The shapes are built already, so that step is skipped. The helper estimates "read" from the
    # copy at its own speed.
    assert _steps(messages) == ["read", "triangles", "parts", "model"]
    assert messages[0] == {"type": "step", "step": "read", "reopen": True}
    assert len(again["parts"]) == truth["counts"]["leafInstances"] - len(again["skipped"])
    assert len(again["shapes"]) == truth["counts"]["uniqueParts"]
    assert [part["path"] for part in again["parts"]] == [part["path"] for part in first["parts"]]
    assert again["skipped"] == first["skipped"]
    for key, shape in first["shapes"].items():
        found = again["shapes"][key]
        assert (found["name"], found["colour"], found["triangles"]) == (
            shape["name"],
            shape["colour"],
            shape["triangles"],
        )
        assert found["volume"] == pytest.approx(shape["volume"], rel=1e-9)
    for before, after in zip(first["parts"], again["parts"], strict=True):
        assert np.allclose(before["transform"], after["transform"], atol=1e-9)
    named = [(node.get("name"), node.get("extras")) for node in first_gltf["nodes"]]
    assert [(node.get("name"), node.get("extras")) for node in again_gltf["nodes"]] == named
    materials = [m["pbrMetallicRoughness"]["baseColorFactor"] for m in first_gltf["materials"]]
    assert [
        m["pbrMetallicRoughness"]["baseColorFactor"] for m in again_gltf["materials"]
    ] == materials


def test_the_reopen_copy_is_saved_and_opened_in_a_folder_named_outside_english(
    reopened: dict[str, Any], tmp_path: Path
) -> None:
    # On Windows the copy sits in the person's own folder, such as C:\Users\José.
    copy = tmp_path / "José 张伟" / "reopen.xbf"
    process(reopened["step"], tmp_path / "first", copy)
    code, messages, _ = process(reopened["step"], tmp_path / "again", copy)
    assert code == 0, messages
    assert _steps(messages) == ["read", "triangles", "parts", "model"]


@pytest.mark.parametrize("damage", ["cut short", "not opencascade"])
def test_a_broken_reopen_copy_falls_back_to_the_step_and_is_made_again(
    reopened: dict[str, Any], tmp_path: Path, damage: str
) -> None:
    copy = tmp_path / "reopen.xbf"
    saved: bytes = reopened["saved"]
    copy.write_bytes(saved[: len(saved) // 2] if damage == "cut short" else b"not a copy")
    code, messages, parts = process(reopened["step"], tmp_path / "job", copy)
    assert code == 0, messages
    assert "shapes" in _steps(messages)
    assert [message for message in messages if message.get("step") == "read"] == [
        {"type": "step", "step": "read", "reopen": True},
        {"type": "step", "step": "read"},
    ]
    assert parts is not None and len(parts["parts"]) > 0
    assert copy.stat().st_size == len(saved)
    assert not list(tmp_path.rglob(".saving-*"))
