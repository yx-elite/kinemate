"""The cell's score: a right proposal gets every point, and each mistake loses its own point."""

from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Any

import pytest
from kinemate_test_machines import cell, conveyor
from kinemate_test_machines.score import cell_cycle_check, cell_score, main

SURE = {"evidence": "From the truth file", "sure": "high"}
VECTORS = {"X": [1, 0, 0], "Y": [0, 1, 0], "Z": [0, 0, 1]}


@pytest.fixture(scope="module")
def key() -> dict[str, Any]:
    """The truth file, as a reader of the JSON file sees it."""
    return json.loads(json.dumps(cell.build()[2]))


def _vector(axis: str) -> list[int]:
    sign = -1 if axis.startswith("-") else 1
    return [sign * c for c in VECTORS[axis.lstrip("+-")]]


def _right(truth: dict[str, Any]) -> dict[str, Any]:
    """A right proposal, made from the truth file, with paths as the tool box gives them."""

    def full(name: str) -> list[str]:
        return [f"{truth['name']}/{p}" for p in truth["groups"][name]]

    groups: list[dict[str, Any]] = []
    for motion in truth["motions"]:
        name = motion["group"]
        group = {"id": name, "name": motion["name"], "parts": full(name)} | SURE
        group |= {"axis": _vector(motion["axis"]), "modelledAt": motion.get("modelledAt", 0)}
        if motion["type"] == "linear":
            group |= {"kind": "slide", "travel": motion["stroke"]}
        elif "drive" in motion:
            group |= {"kind": "turn", "travel": 360, "modelledAt": 0}
            group |= {"origin": motion["drive"]["at"], "parts": full(name)}
        else:
            group |= {"kind": "turn", "travel": motion["angle"], "origin": motion["origin"]}
        if "on" in motion:
            group["on"] = motion["on"]
        if "freeTravel" in motion:
            group["carries"] = {"from": motion["freeTravel"], "way": motion["carries"]}
        groups.append(group)
    for thing in truth["carried"]:
        name = thing["group"]
        carried = {"id": name, "name": name, "kind": "carried", "parts": full(name)} | SURE
        if thing["heldBy"]:
            carried["on"] = thing["heldBy"]
        groups.append(carried)
    belts = [
        {"id": b["id"], "name": b["name"], "parts": [f"{truth['name']}/{p}" for p in b["parts"]]}
        | {"direction": _vector(b["direction"]), "surface": b["surface"], "on": b["on"]}
        | SURE
        for b in truth["belts"]
    ]
    stations = [{"name": p["name"], "at": p["at"]} for p in truth["places"]]

    def step(id: str, start: dict[str, Any], **what: Any) -> dict[str, Any]:
        return {"id": id, "start": start, "time": 1, "why": "Guessed"} | what

    cycle = [
        step("over-nest", {"first": True}, do="move", group="carriage", to=0),
        step("down", {"after": "over-nest"}, do="move", group="lift", to=0),
        step("close-1", {"after": "down"}, do="move", group="jaw1", to=6),
        step("close-2", {"with": "close-1"}, do="move", group="jaw2", to=6),
        step("take", {"after": "close-1"}, do="pass", thing="cap", to="jaw1"),
        step("up", {"after": "take"}, do="move", group="lift", to=100),
        step("over-load", {"after": "up"}, do="move", group="carriage", to=300),
        step("clamp", {"with": "over-load"}, do="move", group="clamp", to=90),
        step("press", {"after": "over-load"}, do="move", group="lift", to=0),
        step("on-housing", {"after": "press"}, do="pass", thing="cap", to="housing1"),
        step("unclamp", {"after": "on-housing"}, do="move", group="clamp", to=0),
        step("index", {"after": "unclamp"}, do="move", group="table", to=90),
        step("push", {"after": "index"}, do="move", group="pusher", to=80),
        step("onto-belt", {"after": "push"}, do="pass", thing="housing1", to="outfeed"),
        step("back", {"after": "onto-belt"}, do="move", group="pusher", to=0),
        step("lower", {"after": "onto-belt"}, do="move", group="outfeedLift", to=0),
        step("run-out", {"after": "lower"}, do="run", belt="outfeed"),
    ]
    return {"belts": belts, "groups": groups, "stations": stations, "cycle": cycle}


def _group(proposal: dict[str, Any], id: str) -> dict[str, Any]:
    return next(g for g in proposal["groups"] if g["id"] == id)


def _change(truth: dict[str, Any], change: Any) -> list[str]:
    """The names of the points a right proposal gets wrong after `change`."""
    proposal = copy.deepcopy(_right(truth))
    change(proposal)
    return [p.name for p in cell_score(proposal, truth) if not p.ok]


def _merge_housings(proposal: dict[str, Any]) -> None:
    first = _group(proposal, "housing1")
    for id in ("housing2", "housing3"):
        first["parts"] += _group(proposal, id)["parts"]
        proposal["groups"].remove(_group(proposal, id))


def _invent_belt(proposal: dict[str, Any]) -> None:
    belt = {"id": "belt", "name": "Belt", "parts": _group(proposal, "table")["parts"][:1]}
    proposal["belts"].append(belt | {"direction": [1, 0, 0], "surface": 120} | SURE)


def _section(proposal: dict[str, Any]) -> list[str]:
    """The belt section's parts in the lift's group: all of it but the lift's carriage."""
    return [p for p in _group(proposal, "outfeedLift")["parts"] if "Outfeed Belt (SUB)" in p]


def _section_in_belt_only(proposal: dict[str, Any]) -> None:
    lift = _group(proposal, "outfeedLift")
    lift["parts"] = [p for p in lift["parts"] if p not in _section(proposal)]


def _section_nowhere(proposal: dict[str, Any]) -> None:
    gone = _section(proposal)
    _section_in_belt_only(proposal)
    belt = proposal["belts"][0]
    belt["parts"] = [p for p in belt["parts"] if p not in gone]


def test_a_right_proposal_gets_every_point(key: dict[str, Any]) -> None:
    points = cell_score(_right(key), key)
    assert len(points) == 19
    assert [p.name for p in points if not p.ok] == []
    assert cell_cycle_check(_right(key), key).ok


@pytest.mark.parametrize(
    ("change", "lost"),
    [
        (lambda p: _group(p, "lift").pop("on"), ["Gantry lift is mounted on the Gantry carriage"]),
        (
            lambda p: _group(p, "jaw2").update(on="carriage"),
            ["Gripper jaw 1 and Gripper jaw 2 are mounted on the Gantry lift"],
        ),
        (
            lambda p: _group(p, "pusher")["carries"].pop("way"),
            ["Pusher pushes its part from where it meets it"],
        ),
        (
            lambda p: _group(p, "pusher")["carries"].update(**{"from": 40}),
            ["Pusher pushes its part from where it meets it"],
        ),
        (_merge_housings, ["Each of the 4 carried things is its own carried group"]),
        (_invent_belt, ["No other belt is invented"]),
        (
            lambda p: p["belts"][0].pop("on"),
            ["Outfeed belt is mounted on the Outfeed lift"],
        ),
        (
            lambda p: p["belts"][0].update(direction=[0, 1, 0]),
            ["Outfeed belt runs -Y with its top at 268"],
        ),
        (
            lambda p: p["belts"][0].update(surface=118),
            [
                "Outfeed belt runs -Y with its top at 268",
                "No other belt is invented",
                "Outfeed belt is mounted on the Outfeed lift",
            ],
        ),
        (_section_nowhere, ["Outfeed lift slides 150 mm along +Z"]),
        (
            lambda p: _group(p, "outfeedLift")["parts"].append(
                f"{cell.NAME}/Outfeed Lift (SUB):1/Lift Guide 150:1"
            ),
            ["Outfeed lift slides 150 mm along +Z"],
        ),
        (
            lambda p: _group(p, "outfeedLift").update(modelledAt=0),
            ["Outfeed lift slides 150 mm along +Z"],
        ),
        (
            lambda p: _group(p, "outfeedDrive").pop("on"),
            ["Outfeed drive pulley is mounted on the Outfeed lift"],
        ),
        (
            lambda p: _group(p, "outfeedDrive").update(axis=[0, 1, 0]),
            ["Outfeed drive pulley turns about X"],
        ),
        (
            lambda p: _group(p, "housing2").update(on="pusher"),
            ["Each carried thing starts on the right holder"],
        ),
        (
            lambda p: _group(p, "cap").update(on="jaw1"),
            ["Each carried thing starts on the right holder"],
        ),
        (
            lambda p: _group(p, "table").update(axis=[0, 0, -1]),
            ["Index table turns 90 degrees about +Z"],
        ),
        (
            lambda p: _group(p, "clamp").update(origin=[-140, 60, 20]),
            ["Swing clamp turns 90 degrees about +Z"],
        ),
        (
            lambda p: _group(p, "carriage").update(modelledAt=0),
            ["Gantry carriage slides 300 mm along +X"],
        ),
        (
            lambda p: _group(p, "pusher")["parts"].append(
                f"{cell.NAME}/Pusher Unit (SUB):1/Pusher Cylinder 80st:1"
            ),
            ["Pusher slides 80 mm along -Y"],
        ),
        (lambda p: _group(p, "jaw1").update(travel=12), ["Gripper jaw 1 slides 6 mm along -Y"]),
        (lambda p: p["stations"].pop(), ["Places where things stop are found"]),
    ],
)
def test_each_mistake_loses_its_own_point(
    key: dict[str, Any], change: Any, lost: list[str]
) -> None:
    assert _change(key, change) == lost


def test_the_same_mover_the_other_way_round_counts(key: dict[str, Any]) -> None:
    def flip(proposal: dict[str, Any]) -> None:
        for id in ("lift", "clamp"):
            group = _group(proposal, id)
            group["axis"] = [-c for c in group["axis"]]
            group["modelledAt"] = group["travel"] - group["modelledAt"]

    assert _change(key, flip) == []


def test_a_table_that_spins_counts_by_how_far_it_turns_each_cycle(key: dict[str, Any]) -> None:
    def spins(proposal: dict[str, Any]) -> None:
        _group(proposal, "table").update(spins=True, travel=360)

    def spins_too_far(proposal: dict[str, Any]) -> None:
        spins(proposal)
        next(s for s in proposal["cycle"] if s.get("group") == "table")["to"] = 180

    def parks_first_but_listed_last(proposal: dict[str, Any]) -> None:
        spins(proposal)
        park = {"id": "park", "do": "move", "group": "table", "to": 0, "start": {"first": True}}
        proposal["cycle"].append(park | {"time": 0.5, "why": "Guessed"})

    assert _change(key, spins) == []
    assert _change(key, spins_too_far) == ["Index table turns 90 degrees about +Z"]
    # Where the table ends is its last move in time, not in the list.
    assert _change(key, parks_first_but_listed_last) == []


def test_the_belt_section_may_ride_in_the_lift_or_in_its_belt(key: dict[str, Any]) -> None:
    assert _change(key, _section_in_belt_only) == []

    def section_in_lift_only(proposal: dict[str, Any]) -> None:
        belt = proposal["belts"][0]
        belt["parts"] = [p for p in belt["parts"] if "Flat Belt" in p]

    assert _change(key, section_in_lift_only) == []


def test_an_idler_pulley_may_be_a_turn_of_its_own_on_the_lift(key: dict[str, Any]) -> None:
    def own_turn(proposal: dict[str, Any]) -> None:
        lift = _group(proposal, "outfeedLift")
        idler = [p for p in lift["parts"] if p.endswith(("Pulley Shaft 85:1", "Belt Pulley 30:1"))]
        assert len(idler) == 2
        lift["parts"] = [p for p in lift["parts"] if p not in idler]
        belt = proposal["belts"][0]
        belt["parts"] = [p for p in belt["parts"] if p not in idler]
        turn = {"id": "idler", "name": "Idler pulley", "kind": "turn", "parts": idler} | SURE
        turn |= {"axis": [1, 0, 0], "origin": [0, -164, 253], "travel": 360, "modelledAt": 0}
        proposal["groups"].append(turn | {"on": "outfeedLift"})

    assert _change(key, own_turn) == []

    def not_mounted(proposal: dict[str, Any]) -> None:
        own_turn(proposal)
        _group(proposal, "idler").pop("on")

    assert _change(key, not_mounted) == ["Outfeed lift slides 150 mm along +Z"]


def test_fasteners_may_come_along_or_stay(key: dict[str, Any]) -> None:
    def leave_screws(proposal: dict[str, Any]) -> None:
        table = _group(proposal, "table")
        table["parts"] = [p for p in table["parts"] if cell.SCREW not in p]

    assert _change(key, leave_screws) == []


def test_a_station_may_stand_at_any_height(key: dict[str, Any]) -> None:
    assert _change(key, lambda p: p["stations"][0]["at"].__setitem__(2, 0)) == []


@pytest.mark.parametrize(
    ("drop", "said"),
    [
        ("on-housing", "the cap passing to housing1 after the gripper"),
        ("take", "the cap passing to the gripper"),
        ("push", "the pusher pushing housing1 off"),
        ("onto-belt", "housing1 passing to the outfeed belt"),
        ("lower", "the outfeed lift moving after the part is on its belt"),
        ("run-out", "the outfeed belt running after the part is on it"),
        ("unclamp", "clamp"),
    ],
)
def test_the_cycle_tells_what_it_leaves_out(key: dict[str, Any], drop: str, said: str) -> None:
    proposal = _right(key)
    proposal["cycle"] = [s for s in proposal["cycle"] if s["id"] != drop]
    for s in proposal["cycle"]:
        if s["start"].get("after") == drop:
            s["start"] = {"first": True}
    if drop == "unclamp":
        proposal["cycle"] = [s for s in proposal["cycle"] if s["id"] != "clamp"]
    check = cell_cycle_check(proposal, key)
    assert not check.ok
    assert said in check.why


def test_the_belt_may_run_before_its_lift_moves(key: dict[str, Any]) -> None:
    proposal = _right(key)
    steps = {s["id"]: s for s in proposal["cycle"]}
    steps["run-out"]["start"] = {"after": "onto-belt"}
    steps["lower"]["start"] = {"after": "run-out"}
    assert cell_cycle_check(proposal, key).ok


def test_the_cap_must_reach_its_housing_after_the_gripper(key: dict[str, Any]) -> None:
    proposal = _right(key)
    on_housing = next(s for s in proposal["cycle"] if s["id"] == "on-housing")
    on_housing["start"] = {"first": True}
    assert "after the gripper" in cell_cycle_check(proposal, key).why


@pytest.mark.parametrize("machine", ["cell", "conveyor"])
def test_the_command_picks_the_checks_by_kind(
    machine: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture
) -> None:
    from test_score import _right as conveyor_right

    _, truth_path = {"cell": cell, "conveyor": conveyor}[machine].write(tmp_path)
    truth = json.loads(truth_path.read_text(encoding="utf-8"))
    right = {"cell": _right, "conveyor": conveyor_right}[machine](truth)
    proposal = tmp_path / "proposal.json"
    proposal.write_text(json.dumps(right), encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["kinemate-score", str(proposal), str(truth_path), "--json"])
    with pytest.raises(SystemExit) as ended:
        main()
    out = json.loads(capsys.readouterr().out)
    assert ended.value.code == 0
    assert out["right"] == out["of"] == {"cell": 19, "conveyor": 12}[machine]
    assert out["cycle"]["ok"]
