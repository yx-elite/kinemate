"""The process job writes a part list that matches the test machines' truth files."""

from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from kinemate_test_machines.conveyor import COVER_GREY, MOTOR_BLUE
from kinemate_worker.mesh import mesh_shapes, triangle_count
from kinemate_worker.part_list import measure
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.TopoDS import TopoDS_Shape
from schemas import check_shape
from worker_runs import make_conveyor, make_line, run_worker

# Exact shapes, not triangles, so places match to a hundredth of a millimetre.
NEAR_MM = 0.01


def _process(step: Path, job: Path) -> tuple[int, list[dict[str, Any]], dict[str, Any] | None]:
    request = {
        "format": 1,
        "job": "process",
        "step": str(step),
        "out": str(job),
        "sha256": "0" * 64,
        "recipe": 1,
    }
    check_shape("WorkerRequest", request)
    code, messages = run_worker(job, request)
    parts = job / "parts.json"
    return code, messages, json.loads(parts.read_text(encoding="utf-8")) if parts.exists() else None


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> tuple[dict, list[dict], dict, dict]:
    folder = tmp_path_factory.mktemp("conveyor")
    step, truth = make_conveyor(folder)
    code, messages, parts = _process(step, folder / "job")
    assert code == 0, messages
    assert parts is not None
    return truth, messages, parts, _gltf(folder / "job" / "raw.glb")


def _gltf(glb: Path) -> dict[str, Any]:
    """The JSON part of a GLB file."""
    data = glb.read_bytes()
    (length,) = struct.unpack_from("<I", data, 12)
    return json.loads(data[20 : 20 + length])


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


def _linear(srgb: float) -> float:
    return srgb / 12.92 if srgb <= 0.04045 else ((srgb + 0.055) / 1.055) ** 2.4


def test_the_line_in_inches_gives_a_part_list_in_mm(tmp_path: Path) -> None:
    folder = make_line(tmp_path)
    truth = json.loads((folder / "test-line.truth.json").read_text(encoding="utf-8"))
    module = truth["modules"]["conveyor"]
    _, _, conveyor_parts = _process(folder / module["file"], tmp_path / "conveyor-job")
    code, _, line_parts = _process(folder / "test-line.step", tmp_path / "line-job")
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
    code, messages, parts = _process(text, tmp_path / "job")
    assert code == 1
    assert messages[-1] == {"type": "error", "code": "NOT_STEP", "message": messages[-1]["message"]}
    assert parts is None
