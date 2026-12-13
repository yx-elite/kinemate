"""The score: a right proposal gets every point, and each mistake loses its own point."""

from __future__ import annotations

import copy
import json
from typing import Any

import pytest
from kinemate_test_machines import conveyor
from kinemate_test_machines.score import carry_check, cycle_check, score

SURE = {"evidence": "From the truth file", "sure": "high"}


@pytest.fixture(scope="module")
def key() -> dict[str, Any]:
    """The truth file, as a reader of the JSON file sees it."""
    return json.loads(json.dumps(conveyor.build()[2]))


def _right(truth: dict[str, Any]) -> dict[str, Any]:
    """A right proposal, made from the truth file, with paths as the tool box gives them."""

    def full(paths: list[str]) -> list[str]:
        return [f"{truth['name']}/{p}" for p in paths]

    axis = {"+X": [1, 0, 0], "-X": [-1, 0, 0]}
    belts = [
        {"id": layer["name"], "name": f"{layer['name']} belt", "parts": full(["Frame (SUB):1"])}
        | {"direction": axis[layer["direction"]], "surface": layer["beltSurfaceY"]}
        | SURE
        for layer in truth["layers"]
    ]
    groups: list[dict[str, Any]] = []
    for motion in truth["motions"]:
        name = motion["group"]
        if motion["type"] == "linear":
            drawn = {"up": motion["stroke"], "down": 0}.get(motion["modelledAt"])
            drawn = motion["modelledAt"] if drawn is None else drawn
            slide = {"kind": "slide", "axis": [0, 1, 0], "travel": motion["stroke"]}
            parts = full(truth["groups"][name])
            groups.append({"id": name.lower(), "name": name, "parts": parts} | slide | SURE)
            groups[-1]["modelledAt"] = drawn
            if "freeTravel" in motion:
                groups[-1]["carries"] = {"from": motion["freeTravel"]}
        else:
            turn = {"kind": "turn", "axis": [0, 0, 1], "origin": motion["drive"]["at"]}
            turn |= {"travel": 360, "modelledAt": 0}
            parts = full(motion["drive"]["parts"])
            groups.append({"id": name.lower(), "name": name, "parts": parts} | turn | SURE)
    for at, pallet in enumerate(truth["pallets"], start=1):
        carried = {"kind": "carried", "on": pallet["layer"], "parts": full([pallet["path"]])}
        groups.append({"id": f"pallet-{at}", "name": f"Pallet {at}"} | carried | SURE)
    stations = [
        {"name": f"Station {s['n']}", "at": [s["palletX"], 900, 0]} for s in truth["stations"]
    ]
    step = {"time": 1, "why": "Guessed"}
    cycle = [{"id": "run-top", "do": "run", "belt": "top", "start": {"first": True}} | step]
    cycle += [{"id": "run-bottom", "do": "run", "belt": "bottom", "start": {"with": "run-top"}}]
    cycle[-1] |= step
    for group in groups:
        if group["kind"] == "slide":
            move = {"do": "move", "group": group["id"], "to": group["travel"]}
            cycle.append({"id": f"move-{group['id']}", "start": {"after": "run-top"}} | move | step)
    return {"belts": belts, "groups": groups, "stations": stations, "cycle": cycle}


def _wrong(key: dict[str, Any]) -> list[str]:
    """The names of the points the proposal gets wrong."""
    return [p.name for p in score(key["proposal"], key["truth"]) if not p.ok]


def _change(truth: dict[str, Any], change: Any) -> list[str]:
    proposal = copy.deepcopy(_right(truth))
    change(proposal)
    return _wrong({"proposal": proposal, "truth": truth})


def _group(proposal: dict[str, Any], id: str) -> dict[str, Any]:
    return next(g for g in proposal["groups"] if g["id"] == id)


def test_a_right_proposal_gets_12_of_12(key: dict[str, Any]) -> None:
    points = score(_right(key), key)
    assert len(points) == 12
    assert [p.name for p in points if not p.ok] == []
    assert cycle_check(_right(key), key).ok
    assert all(p.ok for p in carry_check(_right(key), key))


def test_shared_pallets_and_a_lift_that_carries_nothing_are_named(key: dict[str, Any]) -> None:
    proposal = _right(key)
    pallets = [g for g in proposal["groups"] if g["kind"] == "carried"]
    pallets[0]["parts"] += pallets[1]["parts"]
    proposal["groups"].remove(pallets[1])
    del _group(proposal, "popup")["carries"]
    assert [p.ok for p in carry_check(proposal, key)] == [False, False]
    _group(proposal, "popup")["carries"] = {"from": 40}
    assert "from 40 mm, should be 10 mm" in carry_check(proposal, key)[1].why


def test_the_same_slide_upside_down_counts(key: dict[str, Any]) -> None:
    def flip(proposal: dict[str, Any]) -> None:
        popup = _group(proposal, "popup")
        popup["axis"] = [0, -1, 0]
        popup["modelledAt"] = popup["travel"] - popup["modelledAt"]

    assert _change(key, flip) == []


@pytest.mark.parametrize(
    ("change", "lost"),
    [
        (lambda p: p["belts"][0].update(direction=[1, 0, 0]), ["Top belt runs -X"]),
        (
            lambda p: p["belts"][1].update(surface=600),
            ["Bottom belt runs +X", "Pallets ride on their belts"],
        ),
        (lambda p: p["stations"].pop(), ["Station 3 at 0"]),
        (lambda p: p["stations"][0]["at"].__setitem__(0, 1040), ["Station 1 at 1000"]),
        (lambda p: _group(p, "stop2").update(modelledAt=0), ["Stopper 2 rises"]),
        (lambda p: _group(p, "stop1").update(travel=40), ["Stopper 1 rises"]),
        (lambda p: _group(p, "stop3").update(axis=[1, 0, 0]), ["Stopper 3 rises"]),
        (lambda p: _group(p, "popup")["parts"].pop(), ["Pop-up lifts"]),
        (
            lambda p: _group(p, "pulleytop").update(origin=[1440, 860, 0]),
            ["Top drive pulley turns"],
        ),
        (lambda p: _group(p, "pulleybottom").update(axis=[0, 1, 0]), ["Bottom drive pulley turns"]),
        (lambda p: _group(p, "pallet-5").update(on="top"), ["Pallets ride on their belts"]),
    ],
)
def test_each_mistake_loses_its_own_point(
    key: dict[str, Any], change: Any, lost: list[str]
) -> None:
    assert _change(key, change) == lost


def test_a_part_that_never_moves_spoils_its_group(key: dict[str, Any]) -> None:
    def add_frame(proposal: dict[str, Any]) -> None:
        _group(proposal, "stop1")["parts"].append(f"{key['name']}/Frame (SUB):1")

    assert _change(key, add_frame) == ["Stopper 1 rises"]


def test_fasteners_may_come_along(key: dict[str, Any]) -> None:
    def add_screw(proposal: dict[str, Any]) -> None:
        _group(proposal, "popup")["parts"].append(f"{key['name']}/{key['fasteners'][0]}")

    assert _change(key, add_screw) == []


def test_the_cycle_must_move_every_slide_and_run_both_belts(key: dict[str, Any]) -> None:
    proposal = _right(key)
    proposal["cycle"] = [s for s in proposal["cycle"] if s.get("group") != "popup"]
    check = cycle_check(proposal, key)
    assert not check.ok
    assert "popup" in check.why
