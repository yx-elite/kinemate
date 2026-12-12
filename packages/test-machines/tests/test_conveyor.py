"""Read the generated STEP file back and check it against the truth file."""

from __future__ import annotations

from collections import Counter

from conftest import Machine, read_machine
from kinemate_test_machines import conveyor


def _leaves(machine: Machine, part: str) -> dict:
    return {path: leaf for path, leaf in machine.leaves.items() if leaf.part == part}


def _roller(truth: dict, station: int) -> str:
    return next(p for p in truth["groups"][f"stop{station}"] if "Stopper Roller" in p)


def test_tree_matches_truth(machine: Machine, truth: dict) -> None:
    grouped = [path for paths in truth["groups"].values() for path in paths]
    assert machine.root == truth["name"]
    assert len(grouped) == len(set(grouped)), "a part is in two groups"
    assert set(machine.leaves) == set(grouped)
    assert len(machine.leaves) == truth["counts"]["leafInstances"]
    assert len({leaf.part for leaf in machine.leaves.values()}) == truth["counts"]["uniqueParts"]


def test_repeated_parts_are_instances(machine: Machine, truth: dict) -> None:
    parts = Counter(leaf.part for leaf in machine.leaves.values())
    assert parts["Pallet Plate 320"] == len(truth["pallets"]) == 6
    assert parts["Timing Pulley 80"] == 8
    assert sum(parts[name] for name in conveyor.FASTENER_NAMES) == len(truth["fasteners"])
    assert len(truth["fasteners"]) > 150


def test_stoppers_raised_and_lowered(machine: Machine, truth: dict) -> None:
    stroke = next(m["stroke"] for m in truth["motions"] if m["group"] == "stop1")
    for station in truth["stations"]:
        n = station["n"]
        roller = _roller(truth, n)
        x_min, _, _, x_max, top_y, _ = machine.leaves[roller].bbox
        assert (x_min + x_max) / 2 == station["stopperRollerX"]
        raised = n == conveyor.RAISED_STOPPER
        assert top_y == conveyor.TOP + (stroke if raised else 0)


def test_raised_stopper_holds_a_pallet(machine: Machine, truth: dict) -> None:
    station = truth["stations"][conveyor.RAISED_STOPPER - 1]
    roller = _roller(truth, conveyor.RAISED_STOPPER)
    roller_front = machine.leaves[roller].bbox[3]
    plates = _leaves(machine, "Pallet Plate 320").values()
    assert any(plate.bbox[0] == roller_front for plate in plates)
    assert any((plate.bbox[0] + plate.bbox[3]) / 2 == station["palletX"] for plate in plates)


def test_popup_lifts_its_pallet(machine: Machine, truth: dict) -> None:
    popup = next(m for m in truth["motions"] if m["group"] == "popup")
    lift = popup["modelledAt"] - popup["freeTravel"]
    carriage = next(p for p in truth["groups"]["popup"] if "Lift Carriage" in p)
    carriage_top = machine.leaves[carriage].bbox[4]
    assert carriage_top == conveyor.TOP + lift
    plates = _leaves(machine, "Pallet Plate 320").values()
    assert any(plate.bbox[1] == carriage_top for plate in plates)


def test_motors_sit_at_the_end_each_belt_runs_to(machine: Machine, truth: dict) -> None:
    motors = sorted(
        _leaves(machine, conveyor.OLD_LETTERS_NAME).values(), key=lambda leaf: leaf.bbox[1]
    )
    bottom, top = motors
    layers = {layer["name"]: layer for layer in truth["layers"]}
    assert layers["top"]["motorEnd"] == "-X" and top.bbox[3] < -1000
    assert layers["bottom"]["motorEnd"] == "+X" and bottom.bbox[0] > 1000
    assert top.bbox[1] < layers["top"]["beltSurfaceY"] < top.bbox[4]


def test_colours_including_one_per_face(machine: Machine) -> None:
    for belt in _leaves(machine, "Timing Belt 60").values():
        assert {belt.color, *belt.face_colors} - {None} == {conveyor.BELT_BLACK}
    for motor in _leaves(machine, conveyor.OLD_LETTERS_NAME).values():
        assert conveyor.COVER_GREY in motor.face_colors
        assert conveyor.MOTOR_BLUE in motor.face_colors


def test_pulleys_turn_about_z(machine: Machine, truth: dict) -> None:
    for group in ("pulleyTop", "pulleyBottom"):
        for path in truth["groups"][group]:
            x0, y0, z0, x1, y1, z1 = machine.leaves[path].bbox
            assert x1 - x0 == y1 - y0 != z1 - z0, "round in XY, so the axis is Z"


def test_drive_pulleys_sit_on_the_motor_end_shaft(machine: Machine, truth: dict) -> None:
    for layer, group in zip(truth["layers"], ("pulleyTop", "pulleyBottom"), strict=True):
        drive = next(m["drive"] for m in truth["motions"] if m["group"] == group)
        assert set(drive["parts"]) < set(truth["groups"][group])
        assert drive["at"][0] * (1 if layer["motorEnd"] == "+X" else -1) > 0
        for path in drive["parts"]:
            x0, y0, _, x1, y1, _ = machine.leaves[path].bbox
            assert [(x0 + x1) / 2, (y0 + y1) / 2] == drive["at"][:2]


def test_every_motion_names_a_group(truth: dict) -> None:
    for motion in truth["motions"]:
        assert truth["groups"][motion["group"]]


def test_same_content_every_build(machine: Machine, tmp_path) -> None:
    step, _ = conveyor.write(tmp_path)
    assert read_machine(step) == machine
