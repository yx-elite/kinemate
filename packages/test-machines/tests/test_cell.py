"""Read the generated cell back and check it against its truth file."""

from __future__ import annotations

import math
from collections import Counter
from pathlib import Path

from conftest import Leaf, Machine, read_machine
from kinemate_test_machines import cell


def _centre(leaf: Leaf) -> tuple[float, float, float]:
    x0, y0, z0, x1, y1, z1 = leaf.bbox
    return ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)


def _motion(truth: dict, group: str) -> dict:
    return next(m for m in truth["motions"] if m["group"] == group)


def _place(truth: dict, name: str) -> list[float]:
    return next(p["at"] for p in truth["places"] if p["name"] == name)


def _one(machine: Machine, truth: dict, group: str, part: str) -> Leaf:
    return next(machine.leaves[p] for p in truth["groups"][group] if part in p)


def _body(machine: Machine, truth: dict, housing: str) -> Leaf:
    return _one(machine, truth, housing, "Housing Body 40")


def test_tree_matches_truth(cell_machine: Machine, cell_truth: dict) -> None:
    grouped = [path for paths in cell_truth["groups"].values() for path in paths]
    assert cell_machine.root == cell_truth["name"]
    assert len(grouped) == len(set(grouped)), "a part is in two groups"
    assert set(cell_machine.leaves) == set(grouped)
    assert len(cell_machine.leaves) == cell_truth["counts"]["leafInstances"]
    unique = {leaf.part for leaf in cell_machine.leaves.values()}
    assert len(unique) == cell_truth["counts"]["uniqueParts"]


def test_every_motion_and_carried_thing_names_a_group(cell_truth: dict) -> None:
    named = [m["group"] for m in cell_truth["motions"]]
    named += [t["group"] for t in cell_truth["carried"]]
    assert all(cell_truth["groups"][group] for group in named)
    assert set(cell_truth["groups"]) == {"static", *named}
    for motion in cell_truth["motions"]:
        assert motion.get("on") in {None, *named}


def test_counts_and_fasteners(cell_machine: Machine, cell_truth: dict) -> None:
    parts = Counter(leaf.part for leaf in cell_machine.leaves.values())
    assert parts["Housing Body 40"] == 3
    assert parts["Fixture Plate 60"] == 4
    assert parts[cell.SCREW] == len(cell_truth["fasteners"]) == 12
    on_table = set(cell_truth["fasteners"]) & set(cell_truth["groups"]["table"])
    assert len(on_table) == 8, "the fixture screws turn with the table"


def test_fixtures_sit_90_degrees_apart_round_the_table(
    cell_machine: Machine, cell_truth: dict
) -> None:
    table = _motion(cell_truth, "table")
    angles = []
    for path in cell_truth["groups"]["table"]:
        if "Fixture Plate 60" in path:
            x, y, _ = _centre(cell_machine.leaves[path])
            x, y = x - table["origin"][0], y - table["origin"][1]
            assert math.hypot(x, y) == cell.FIXTURE_R
            angles.append(round(math.degrees(math.atan2(y, x))) % 360)
    assert sorted(angles) == [0, 90, 180, 270]
    assert table["angle"] == 90


def test_housings_and_cap_sit_where_the_truth_says(cell_machine: Machine, cell_truth: dict) -> None:
    for thing in cell_truth["carried"]:
        if thing["heldBy"] == "table":
            x, y, z = _centre(_body(cell_machine, cell_truth, thing["group"]))
            assert [x, y] == thing["at"]
            assert z == _place(cell_truth, "Load position")[2]
    load = _place(cell_truth, "Load position")
    assert list(_centre(_body(cell_machine, cell_truth, "housing1"))) == load
    cap = cell_machine.leaves[cell_truth["groups"]["cap"][0]]
    assert list(_centre(cap)) == _place(cell_truth, "Infeed nest")
    nest = next(leaf for leaf in cell_machine.leaves.values() if leaf.part == "Infeed Nest")
    assert nest.bbox[5] == cap.bbox[2] + 8, "the cap's flange rests on the nest"


def test_the_unload_fixture_is_empty(cell_machine: Machine, cell_truth: dict) -> None:
    unload = _place(cell_truth, "Unload position")
    for thing in cell_truth["carried"]:
        if thing["heldBy"] == "table":
            assert _centre(_body(cell_machine, cell_truth, thing["group"]))[:2] != tuple(unload[:2])


def test_the_carriage_is_drawn_away_from_the_nest(cell_machine: Machine, cell_truth: dict) -> None:
    carriage = _motion(cell_truth, "carriage")
    plate = _one(cell_machine, cell_truth, "carriage", "Carriage Plate")
    nest_x = _place(cell_truth, "Infeed nest")[0]
    assert _centre(plate)[0] == nest_x + carriage["modelledAt"]
    assert nest_x + carriage["stroke"] == _place(cell_truth, "Load position")[0]


def test_the_lift_is_drawn_up_and_the_jaws_open(cell_machine: Machine, cell_truth: dict) -> None:
    lift = _motion(cell_truth, "lift")
    cap = cell_machine.leaves[cell_truth["groups"]["cap"][0]]
    cap_radius = (cap.bbox[4] - cap.bbox[1]) / 2
    for jaw in ("jaw1", "jaw2"):
        motion = _motion(cell_truth, jaw)
        leaf = cell_machine.leaves[cell_truth["groups"][jaw][0]]
        _, y0, z0, _, y1, z1 = leaf.bbox
        # With the lift down, the jaw reaches the cap's flange.
        assert z0 - lift["modelledAt"] < cap.bbox[5] and z1 - lift["modelledAt"] > cap.bbox[2] + 8
        # Its inner face closes onto the cap after its stroke.
        inner = y0 if motion["axis"] == "-Y" else -y1
        assert inner - motion["stroke"] == cap_radius
        assert motion["modelledAt"] == 0


def test_the_pusher_meets_a_part_after_its_free_travel(
    cell_machine: Machine, cell_truth: dict
) -> None:
    pusher = _motion(cell_truth, "pusher")
    assert pusher["axis"] == "-Y" and pusher["modelledAt"] == 0
    plate = _one(cell_machine, cell_truth, "pusher", "Pusher Plate")
    unload = _place(cell_truth, "Unload position")
    housing = _body(cell_machine, cell_truth, "housing1")
    half = (housing.bbox[4] - housing.bbox[1]) / 2
    assert plate.bbox[1] - pusher["freeTravel"] == unload[1] + half
    on_belt = _place(cell_truth, "Outfeed belt")
    assert unload[1] - (pusher["stroke"] - pusher["freeTravel"]) == on_belt[1]
    belt = _one(cell_machine, cell_truth, "outfeedLift", "Flat Belt 50")
    assert belt.bbox[1] < on_belt[1] < belt.bbox[4], "the pushed part's centre is on the belt"
    assert belt.bbox[5] == housing.bbox[2], "drawn up, the belt is level with the fixtures"


def test_the_outfeed_lift_is_drawn_up_and_carries_its_belt(
    cell_machine: Machine, cell_truth: dict
) -> None:
    lift = _motion(cell_truth, "outfeedLift")
    assert lift["axis"] == "+Z" and lift["modelledAt"] == lift["stroke"]
    (want,) = cell_truth["belts"]
    assert want["on"] == "outfeedLift"
    assert set(want["parts"]) <= set(cell_truth["groups"]["outfeedLift"]) | set(
        cell_truth["groups"]["outfeedDrive"]
    )
    belt = _one(cell_machine, cell_truth, "outfeedLift", "Flat Belt 50")
    assert belt.bbox[5] == want["surface"]
    riding = cell_truth["groups"]["outfeedLift"] + cell_truth["groups"]["outfeedDrive"]
    lowest = min(cell_machine.leaves[p].bbox[2] for p in riding)
    base = next(leaf for leaf in cell_machine.leaves.values() if leaf.part == "Base Plate 1100")
    assert lowest - lift["modelledAt"] > base.bbox[5], "lowered, it stays over the base plate"
    guide = next(leaf for leaf in cell_machine.leaves.values() if leaf.part == "Lift Guide 150")
    assert guide.bbox[2] == base.bbox[5], "the guide column stands on the base plate"


def test_the_drive_pulley_sits_at_the_end_the_belt_runs_to(
    cell_machine: Machine, cell_truth: dict
) -> None:
    drive = _motion(cell_truth, "outfeedDrive")
    (want,) = cell_truth["belts"]
    assert drive["on"] == "outfeedLift" and want["direction"] == "-Y"
    for path in drive["drive"]["parts"]:
        _, y0, z0, _, y1, z1 = cell_machine.leaves[path].bbox
        assert [(y0 + y1) / 2, (z0 + z1) / 2] == drive["drive"]["at"][1:]
    pulleys = [
        _centre(cell_machine.leaves[p])[1]
        for p in want["parts"]
        if cell_machine.leaves[p].part == "Belt Pulley 30"
    ]
    assert drive["drive"]["at"][1] == min(pulleys), "the far end, along -Y"
    motor = _one(cell_machine, cell_truth, "outfeedLift", "Belt Motor 40")
    assert _centre(motor)[1:] == tuple(drive["drive"]["at"][1:])


def test_only_the_rod_side_of_each_cylinder_moves(cell_truth: dict) -> None:
    static = {path.rsplit("/", 1)[-1] for path in cell_truth["groups"]["static"]}
    assert {"Pusher Cylinder 80st:1", "Lift Guide 150:1"} <= static
    carriage = [p.rsplit("/", 1)[-1] for p in cell_truth["groups"]["carriage"]]
    assert "Lift Cylinder 100st:1" in carriage, "the lift's body rides on the carriage"
    assert any("Lift Rod" in p for p in cell_truth["groups"]["lift"])


def test_the_clamp_is_drawn_closed_on_the_load_housing(
    cell_machine: Machine, cell_truth: dict
) -> None:
    clamp = _motion(cell_truth, "clamp")
    assert clamp["modelledAt"] == clamp["angle"]
    post = next(leaf for leaf in cell_machine.leaves.values() if leaf.part == "Clamp Post 30")
    assert list(_centre(post)[:2]) == clamp["origin"][:2]
    arm = _one(cell_machine, cell_truth, "clamp", "Swing Arm 110")
    x0, y0, _, x1, y1, _ = arm.bbox
    assert y1 - y0 > x1 - x0, "closed, the arm points along Y"
    pad = _one(cell_machine, cell_truth, "clamp", "Clamp Pad")
    assert pad.bbox[1] == _body(cell_machine, cell_truth, "housing1").bbox[4]


def test_the_header_says_z_up(cell_files: tuple[Path, dict]) -> None:
    header = cell_files[0].read_text(encoding="cp1252")[:2000]
    line = header[header.index("FILE_NAME(") :].split(";", 1)[0]
    assert "Z up" in line
    for program in ("inventor", "solidworks", "creo"):
        assert program not in line.lower()


def test_same_content_every_build(cell_machine: Machine, tmp_path: Path) -> None:
    step, _ = cell.write(tmp_path)
    assert read_machine(step) == cell_machine
