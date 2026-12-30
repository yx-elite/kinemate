"""Kinora hands in a big motion part by part, repeats a round, and changes many things at once."""

from __future__ import annotations

import copy
import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import anyio
import pytest
from kinemate_toolbox.cycle import ENGINEER_WHY, CycleError, onto
from kinemate_toolbox.proposal import timing
from kinemate_toolbox.rounds import repeat
from kinemate_worker.messages import write_json
from kinemate_worker.shapes import shape_problem
from mcp import Client
from test_hand_in import _answer_later, _proposal
from test_steps import APPROVED, _handed_in, _motion, _server, _takes_changes, _text
from toolbox_runs import call, conveyor_run, error

Conveyor = tuple[Path, dict[str, Any]]
PRINTERS = 5
PLATES = 18
"""How many plates each printer gets: 12 steps for each, so five printers take over a thousand."""


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> Conveyor:
    return conveyor_run(tmp_path_factory)


def _farm(truth: dict[str, Any]) -> dict[str, Any]:
    """A made-up shuttle with an arm that serves five printers, every step written out by hand:
    the same round at each printer, with its own door, plate and place, and printer 3 with a slower
    door and no brush. A thousand steps and more."""
    parts = _proposal(truth)["belts"][0]["parts"]
    sure = {"evidence": "Made up", "sure": "high", "parts": parts}
    slide = {"kind": "slide", "axis": [1, 0, 0], "modelledAt": 0} | sure
    turn = {"kind": "turn", "axis": [0, 1, 0], "origin": [0, 0, 0], "modelledAt": 0} | sure
    groups = [
        slide | {"id": "shuttle", "name": "Shuttle", "travel": 9000},
        turn | {"id": "arm", "name": "Arm", "travel": 180, "on": "shuttle"},
        slide | {"id": "gripper", "name": "Gripper", "travel": 300, "on": "arm"},
    ]
    stations, cycle = [], list[dict[str, Any]]()
    for p in range(1, PRINTERS + 1):
        groups.append(slide | {"id": f"door-{p}", "name": f"Door {p}", "travel": 400})
        groups.append({"id": f"plate-{p}", "name": f"Plate {p}", "kind": "carried"} | sure)
        stations.append({"name": f"Printer {p}", "at": [p * 1000, 0, 0]})

        def add(id: str, step: dict[str, Any], start: dict[str, Any], why: str, p: int = p) -> str:
            named = id if p == 1 else f"{id}-p{p}"
            cycle.append({"id": named, "start": start, "time": 0.5, "why": why} | step)
            return named

        def go(group: str, to: float) -> dict[str, Any]:
            return {"do": "move", "group": group, "to": to}

        start = {"after": cycle[-1]["id"]} if cycle else {"first": True}
        last = add("drive", go("shuttle", p * 1000), start, f"Drives to Printer {p}")
        slow = {"time": 2} if p == 3 else {}
        # The lamp waits for nothing in the round, but comes on half a second after it starts.
        add("lamp", go("arm", 10) | {"time": 0.2}, {"with": last, "wait": 0.1}, "Looks up")
        opened = add("open", go(f"door-{p}", 400) | slow, {"after": last}, f"Opens door-{p}")
        last = opened
        for n in range(PLATES):
            for at, step, why in (
                ("turn", go("arm", 90), "Turns to the printer"),
                ("reach", go("gripper", 300), "Reaches in"),
                ("take", {"do": "pass", "thing": f"plate-{p}", "to": "gripper"}, "Takes the plate"),
                ("lift", go("gripper", 100), "Pulls it out"),
                ("back", go("arm", 0), "Turns back"),
                ("place", go("gripper", 250), "Reaches down"),
                ("leave", {"do": "pass", "thing": f"plate-{p}", "to": "ground"}, "Sets it down"),
                ("clear", go("gripper", 0), "Goes clear"),
                ("away", go("arm", 45), "Swings away"),
                ("nudge", go("shuttle", p * 1000 + 20), "Makes room"),
                ("home", go("shuttle", p * 1000), "Comes back"),
            ):
                last = add(f"{at}{n}", step, {"after": last}, why)
            if p != 3:
                add(f"brush{n}", go(f"door-{p}", 380), {"with": last}, "Brushes the door")
                add(f"unbrush{n}", go(f"door-{p}", 400), {"after": cycle[-1]["id"]}, "Opens again")
        add("shut", go(f"door-{p}", 0) | {"time": 9}, {"after": last, "wait": 1}, "Shuts the door")
    return {"belts": [], "groups": groups, "stations": stations, "cycle": cycle}


def _rounds() -> list[dict[str, Any]]:
    """What is different at each printer after the first."""
    rounds = []
    for p in range(2, PRINTERS + 1):
        names = [("door-1", f"door-{p}"), ("plate-1", f"plate-{p}"), ("Printer 1", f"Printer {p}")]
        places = [(1000, p * 1000), (1020, p * 1000 + 20)]
        swap = [{"from": a, "to": b} for a, b in names]
        swap += [{"group": "shuttle", "from": a, "to": b} for a, b in places]
        rounds.append({"name": f"p{p}", "swap": swap})
    brushes = [f"{at}{n}" for n in range(PLATES) for at in ("brush", "unbrush")]
    return [
        one | {"changes": [{"step": "open", "time": 2}], "without": brushes}
        if one["name"] == "p3"
        else one
        for one in rounds
    ]


def test_parts_and_repeats_give_the_same_steps_as_one_whole_hand_in(
    conveyor: Conveyor, tmp_path: Path
) -> None:
    whole = _farm(conveyor[1])
    assert len(whole["cycle"]) > 1000
    server = _server(conveyor, tmp_path, waiting=True)
    # Nothing is saved yet: this is the first motion.
    (tmp_path / "motion.json").unlink()
    _text(call(server, "submit_proposal", proposal=whole))
    in_one = _handed_in(tmp_path)

    (tmp_path / "handed-in.json").unlink()
    round_1 = [step for step in whole["cycle"] if "-p" not in step["id"]]
    said = _text(
        call(server, "submit_proposal", proposal=whole | {"cycle": round_1[:80]}, more=True)
    )
    assert "So far: 80 steps" in said and "The engineer sees nothing yet." in said
    for at in range(80, len(round_1), 80):
        _text(call(server, "change_steps", add=round_1[at : at + 80]))
    asked = {"first": "drive", "last": round_1[-1]["id"], "rounds": _rounds()}
    said = _text(call(server, "change_steps", repeat=asked))
    assert f"So far: {len(whole['cycle'])} steps" in said
    assert not (tmp_path / "handed-in.json").exists(), "nothing shows before it is whole"
    assert _text(call(server, "submit_proposal")).startswith("Handed in.")
    assert _handed_in(tmp_path) == in_one == whole
    # What Kinora wrote for the rounds is a small part of the whole.
    assert len(json.dumps(asked)) < len(json.dumps(whole["cycle"])) / 20


def test_a_mistake_costs_one_part_and_the_engineer_sees_nothing_until_it_is_whole(
    conveyor: Conveyor, tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    whole = _proposal(conveyor[1])
    run, stopper = whole["cycle"]
    assert "nothing to hand in" in error(server, "submit_proposal")
    call(server, "submit_proposal", proposal=whole | {"cycle": [run]}, more=True)
    down = {"id": "s3", "do": "move", "group": "stop1", "to": 99, "start": {"after": "s2"}}
    down |= {"time": 0.3, "why": "Down."}
    refused = error(server, "change_steps", add=[stopper, down])
    assert 'Step "s3" moves "stop1" to 99, past its travel' in refused
    # A step of the wrong shape is named, not only its place in a long list.
    wrong = error(server, "change_steps", add=[stopper, down | {"time": "fast"}])
    assert "doesn't fit the shape" in wrong and '("s3")' in wrong
    # None of the part went in, and the cycle tool shows the parts, not the engineer's cycle.
    said = call(server, "cycle").structured_content
    assert said["cycle"].startswith("Not handed in yet")
    assert [step["id"] for step in said["steps"]] == ["s1"]
    # The approved stopper is missing so far. It holds up only the end, and is held to as ever.
    assert "can't remove it" in error(server, "submit_proposal")
    slower = error(server, "change_steps", add=[stopper | {"time": 1}])
    assert "You may only move its start" in slower
    call(server, "change_steps", add=[stopper, down | {"to": 0}])
    call(server, "change_group", id="top", change={"speed": 200}, why="200 mm/s.")
    assert not (tmp_path / "handed-in.json").exists() and taken == []
    _text(call(server, "submit_proposal"))
    handed = _handed_in(tmp_path)
    assert [step["id"] for step in handed["cycle"]] == ["s1", "s2", "s3"]
    assert handed["belts"][0]["speed"] == 200
    assert "nothing to hand in" in error(server, "submit_proposal")


def test_many_steps_added_to_the_engineers_cycle_in_parts_come_as_one_change(
    conveyor: Conveyor, tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    call(server, "submit_proposal", more=True)
    down = {"id": "s3", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s2"}}
    down |= {"time": 0.3, "why": "Lets the pallet go."}
    call(server, "change_steps", add=[down])
    call(server, "change_steps", add=[down | {"id": "s4", "to": 25, "start": {"after": "s3"}}])
    call(server, "change_steps", changes=[{"step": "s1", "time": 2, "why": "Faster belt."}])
    # Meanwhile the engineer changes what the belt's step says, and adds a step.
    motion = json.loads((tmp_path / "motion.json").read_text(encoding="utf-8"))
    motion["steps"][1]["start"] = {"after": "s1", "wait": 1}
    write_json(tmp_path / "motion.json", motion)
    assert taken == []
    assert _text(call(server, "submit_proposal")).startswith("Done. It is on the engineer's")
    [change] = taken
    assert [found["id"] for found in change["steps"]] == ["s1", "s3", "s4"]
    assert change["why"] == "Lets the pallet go. Faster belt."
    assert shape_problem("ToolboxChange", change) is None
    assert not (tmp_path / "handed-in.json").exists()


FASTER = {"changes": [{"step": "s1", "time": 2, "why": "Faster belt."}]}


def _engineer(folder: Path, edit: Callable[[dict[str, Any]], object]) -> None:
    """The engineer changes the saved motion."""
    motion = json.loads((folder / "motion.json").read_text(encoding="utf-8"))
    edit(motion)
    write_json(folder / "motion.json", motion)


@pytest.fixture
def building(conveyor: Conveyor, tmp_path: Path) -> tuple[Any, list[dict[str, Any]]]:
    """Kinora builds a change of the engineer's cycle, with no step approved, in parts. With it,
    each change that reaches the engineer."""
    server = _server(conveyor, tmp_path)
    _engineer(tmp_path, lambda motion: motion["steps"][1].pop("approved"))
    call(server, "submit_proposal", more=True)
    return server, _takes_changes(tmp_path / "questions")


def test_the_engineers_edit_of_another_field_stays(building: Any, tmp_path: Path) -> None:
    server, taken = building
    call(server, "change_steps", **FASTER, belts=[{"id": "top", "speed": 200}])

    def edit(motion: dict[str, Any]) -> None:
        # A step the engineer changed has no reason of Kinora's any more.
        motion["steps"][0]["start"] = {"first": True, "wait": 4}
        del motion["steps"][0]["why"]
        motion["belts"][0]["name"] = "Main belt"

    _engineer(tmp_path, edit)
    _text(call(server, "submit_proposal"))
    [change] = taken
    [step] = [found["step"] for found in change["steps"]]
    assert step["start"] == {"first": True, "wait": 4}
    assert (step["time"], step["why"]) == (2, "Faster belt.")
    assert change["groups"] == [{"id": "top", "speed": 200}]


def test_a_travel_the_engineer_changed_stays(building: Any, tmp_path: Path) -> None:
    server, taken = building
    call(server, "change_steps", groups=[{"id": "stop1", "startsAt": 5}], why="Starts up.")
    _engineer(tmp_path, lambda motion: motion["groups"][0].update(travel=30))
    assert _text(call(server, "submit_proposal")).startswith("Done. It is on the engineer's")
    assert taken[0]["groups"] == [{"id": "stop1", "startsAt": 5}]
    assert not (tmp_path / "handed-in.json").exists()


def test_a_field_both_changed_stays_the_engineers_until_kinora_asks_again(
    building: Any, tmp_path: Path
) -> None:
    server, taken = building
    speed = {"step": "s2", "time": 0.5, "why": "Softer."}
    call(server, "change_steps", changes=[*FASTER["changes"], speed])
    _engineer(tmp_path, lambda motion: motion["steps"][0].update(time=5))
    refused = error(server, "submit_proposal")
    assert 'Step "s1": you both changed "time". It has the engineer\'s: {"time": 5}.' in refused
    assert taken == [] and "nothing" in refused
    # The rest is kept, and the step is as the engineer has it. Changed again, it is asked for.
    steps = call(server, "cycle").structured_content["steps"]
    assert [step["time"] for step in steps] == [5, 0.5]
    call(server, "change_steps", **FASTER)
    _text(call(server, "submit_proposal"))
    assert [(one["id"], one["step"]["time"]) for one in taken[0]["steps"]] == [
        ("s1", 2),
        ("s2", 0.5),
    ]


def test_a_step_the_engineer_removed_does_not_come_back(building: Any, tmp_path: Path) -> None:
    server, taken = building
    call(server, "change_steps", **FASTER)

    def edit(motion: dict[str, Any]) -> None:
        motion["steps"] = [motion["steps"][1] | {"start": {"first": True}}]

    _engineer(tmp_path, edit)
    refused = error(server, "submit_proposal")
    assert 'Step "s1": you changed it, and the engineer removed it.' in refused
    assert [step["id"] for step in call(server, "cycle").structured_content["steps"]] == ["s2"]
    assert _text(call(server, "submit_proposal")).startswith("Nothing to change")
    assert taken == []


def test_a_step_the_engineer_changed_is_not_removed(building: Any, tmp_path: Path) -> None:
    server, taken = building
    call(server, "change_steps", remove=["s2"], why="Not needed.")
    _engineer(tmp_path, lambda motion: motion["steps"][1].update(time=0.8))
    refused = error(server, "submit_proposal")
    assert 'Step "s2": you removed it, and the engineer changed it.' in refused
    call(server, "change_steps", remove=["s2"], why="Not needed.")
    _text(call(server, "submit_proposal"))
    assert taken[0]["steps"] == [{"id": "s2", "step": None}]


def test_two_new_steps_with_one_name_both_stay(building: Any, tmp_path: Path) -> None:
    server, taken = building
    down = {"id": "s3", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s2"}}
    down |= {"time": 0.3, "why": "Down."}
    last = down | {"id": "s4", "to": 5, "start": {"after": "s3"}}
    call(server, "change_steps", add=[down, last])
    theirs = {key: value for key, value in down.items() if key != "why"}
    theirs |= {"to": 10, "profile": "air", "by": "you"}
    _engineer(tmp_path, lambda motion: motion["steps"].append(theirs))
    # It is refused until Kinora gives its own another name.
    for _ in range(2):
        refused = error(server, "submit_proposal")
        assert 'Step "s3": the engineer added one with this name too.' in refused
    mine = down | {"id": "s5", "start": {"after": "s2", "wait": 1}}
    later = {"step": "s4", "start": {"after": "s5"}, "why": "After it."}
    _text(call(server, "change_steps", remove=["s3"], add=[mine], changes=[later]))
    _text(call(server, "submit_proposal"))
    assert [one["id"] for one in taken[0]["steps"]] == ["s4", "s5"]


def test_a_step_that_moves_something_else_now_is_not_mixed() -> None:
    [step] = _steps(("a", {"first": True}))
    before = {"belts": [], "groups": [], "stations": [], "cycle": [step]}
    mine = before | {"cycle": [step | {"to": 45}]}
    now = before | {"cycle": [step | {"group": "leg"}]}
    merged = onto(now, before, mine)
    assert merged.draft == now and "about something else now" in merged.clashes[0]


@pytest.mark.parametrize(
    ("answer", "kept"), [("The step changed since.", True), (None, True), ("Reject", False)]
)
def test_only_an_answer_of_the_engineers_ends_what_was_built(
    conveyor: Conveyor, tmp_path: Path, answer: str | None, kept: bool
) -> None:
    server = _server(conveyor, tmp_path)
    call(server, "submit_proposal", more=True)
    call(server, "change_steps", **FASTER)
    _answer_later(tmp_path / "questions", answer, "change")
    said = _text(call(server, "submit_proposal"))
    assert ("is kept" in said) == kept
    assert call(server, "cycle").structured_content["steps"][0]["time"] == (2 if kept else 3)


def test_nothing_is_added_while_the_engineer_looks_at_what_was_built(
    conveyor: Conveyor, tmp_path: Path
) -> None:
    server, folder = _server(conveyor, tmp_path), tmp_path / "questions"
    call(server, "submit_proposal", more=True)
    call(server, "change_steps", **FASTER)
    late = {"changes": [{"step": "s1", "time": 0.3, "why": "Late."}]}
    refused: list[Any] = []

    async def both() -> Any:
        async with Client(server) as client, anyio.create_task_group() as tasks:

            async def meanwhile() -> None:
                while not (found := list(folder.glob("*.change.json"))):
                    await anyio.sleep(0.02)
                refused.append(await client.call_tool("change_steps", late))
                refused.append(await client.call_tool("submit_proposal", {"more": True}))
                reply = found[0].with_name(found[0].name.replace(".change.", ".answer."))
                write_json(reply, {"format": 1, "answer": "Reject"})

            tasks.start_soon(meanwhile)
            return await client.call_tool("submit_proposal", {})

    assert _text(anyio.run(both)) == "The engineer rejected this change."
    for one in refused:
        assert one.is_error and "still looks at what you handed in" in one.content[0].text
    # Once they answered, a change goes to them again.
    taken = _takes_changes(folder)
    _text(call(server, "change_steps", **late))
    assert taken[-1]["steps"][0]["step"]["time"] == 0.3


def test_parts_of_an_earlier_turn_are_gone_and_it_says_so(
    conveyor: Conveyor, tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    gone = "doesn't outlive a turn"
    down = {"id": "s9", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s8"}}
    down |= {"time": 0.3, "why": "Down."}
    assert gone in error(server, "submit_proposal")
    waits = error(server, "change_steps", add=[down])
    assert 'waits for "s8", which is not a step' in waits and gone in waits
    assert gone in error(server, "change_steps", changes=[{"step": "s8", "time": 1}])
    asked = {"first": "s8", "last": "s8", "rounds": [{"name": "2"}]}
    assert gone in error(server, "change_steps", repeat=asked)
    # Any other mistake is just a mistake, and so is a wrong name while the parts are there.
    past = error(server, "change_steps", add=[down | {"start": {"after": "s2"}, "to": 99}])
    assert "past its travel" in past and gone not in past
    call(server, "submit_proposal", more=True)
    assert gone not in error(server, "change_steps", add=[down])


def test_one_call_adds_changes_and_removes_and_goes_in_whole_or_not_at_all(
    conveyor: Conveyor, tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    motion = _motion(_proposal(conveyor[1]))
    del motion["steps"][1]["approved"]
    write_json(tmp_path / "motion.json", motion)
    taken = _takes_changes(tmp_path / "questions")
    up = {"id": "up", "do": "move", "group": "stop1", "to": 20, "start": {"after": "s1"}}
    up |= {"time": 0.2, "why": "Up."}
    edit = {
        "remove": ["s2"],
        "changes": [{"step": "s1", "time": 2, "why": "Faster belt."}],
        "add": [up, up | {"id": "down", "to": 0, "start": {"after": "up"}}],
        "groups": [{"id": "stop1", "startsAt": 5}],
        "belts": [{"id": "top", "speed": 200}],
        "why": "A quicker stop.",
    }
    wrong = copy.deepcopy(edit)
    wrong["add"][1]["to"] = 99
    assert "past its travel" in error(server, "change_steps", **wrong)
    assert taken == []
    assert _text(call(server, "change_steps", **edit)).startswith("Done.")
    [change] = taken
    assert change["why"] == "A quicker stop."
    assert [(one["id"], one["step"] is None) for one in change["steps"]] == [
        ("s1", False),
        ("up", False),
        ("down", False),
        ("s2", True),
    ]
    assert change["groups"] == [{"id": "stop1", "startsAt": 5}, {"id": "top", "speed": 200}]
    assert shape_problem("ToolboxChange", change) is None
    assert "Say what to change" in error(server, "change_steps", why="?")
    assert "is no" in error(server, "change_steps", changes=[{"step": "s1", "profile": "air"}])


def test_what_a_change_card_cant_hold_comes_as_a_draft(conveyor: Conveyor, tmp_path: Path) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    assert "give all its fields" in error(server, "change_steps", groups=[{"id": "stop9"}])
    # The approved stopper counts on its travel, so that still needs the engineer's yes.
    longer = {"groups": [{"id": "stop1", "travel": 30}], "why": "A longer stroke."}
    assert 'its group\'s "travel"' in error(server, "change_steps", **longer)
    stopper = _proposal(conveyor[1])["groups"][0]
    said = _text(call(server, "change_steps", groups=[stopper | {"id": "stop2"}], why="Another."))
    assert "sees it as your draft" in said
    assert [group["id"] for group in _handed_in(tmp_path)["groups"]] == ["stop1", "stop2"]
    assert taken == []


def _steps(*rows: tuple[str, dict[str, Any]]) -> list[dict[str, Any]]:
    move = {"do": "move", "group": "arm", "to": 90, "time": 1, "why": "Goes to Nest 1, not Nest 12"}
    return [move | {"id": id, "start": start} for id, start in rows]


def test_a_round_waits_for_its_own_steps_and_keeps_its_times() -> None:
    cycle = _steps(
        ("a", {"first": True, "wait": 1}),
        ("b", {"after": "a", "wait": 0.5}),
        ("c", {"first": True, "wait": 1.25}),
        ("d", {"with": "b"}),
    )
    asked = {"first": "a", "last": "d", "rounds": [{"name": "2"}, {"name": "3"}]}
    asked["rounds"][1]["start"] = {"first": True, "wait": 20}
    new = repeat(cycle, asked)
    assert [(step["id"], step["start"]) for step in new] == [
        # Once the round before is over: "b" and "d" end last, at the same time.
        ("a-2", {"after": "b"}),
        ("b-2", {"after": "a-2", "wait": 0.5}),
        ("c-2", {"with": "a-2", "wait": 0.25}),
        ("d-2", {"with": "b-2"}),
        ("a-3", {"first": True, "wait": 20}),
        ("b-3", {"after": "a-3", "wait": 0.5}),
        ("c-3", {"with": "a-3", "wait": 0.25}),
        ("d-3", {"with": "b-3"}),
    ]
    assert timing([*cycle, *new])["c-3"] == (20.25, 21.25)


def test_a_round_swaps_all_at_once_and_only_whole_words() -> None:
    cycle = _steps(("a", {"first": True}))
    cycle += [
        {"id": "b", "do": "pass", "thing": "box-1", "to": "arm", "at": "Nest 1", "time": 1}
        | {"start": {"after": "a"}, "why": "Takes 箱子 box-1从 Nest 1"}
    ]
    swap = [("arm", "leg"), ("leg", "arm"), ("box-1", "box-2"), ("Nest 1", "Nest 2")]
    one: dict[str, Any] = {"name": "2", "swap": [{"from": a, "to": b} for a, b in swap[:1]]}
    one["swap"] += [{"from": a, "to": b} for a, b in swap[2:]]
    one["swap"].append({"group": "arm", "from": 90.0, "to": 180})
    one["changes"] = [{"step": "b", "time": 3, "start": {"with": "a"}}]
    a, b = repeat(cycle, {"first": "a", "last": "b", "rounds": [one]})
    assert (a["group"], a["to"], a["why"]) == ("leg", 180, "Goes to Nest 2, not Nest 12")
    assert (b["thing"], b["to"], b["at"], b["time"]) == ("box-2", "leg", "Nest 2", 3)
    assert b["why"] == "Takes 箱子 box-2从 Nest 2" and b["start"] == {"with": "a-2"}


@pytest.mark.parametrize(
    ("change", "said"),
    [
        ({"swap": [{"from": "nest", "to": "x"}]}, 'Round "2": No step it repeats has "nest"'),
        ({"swap": [{"group": "arm", "from": 45, "to": 1}]}, 'has "arm" to 45'),
        ({"swap": [{"from": 90, "to": 1}]}, "names its group"),
        ({"without": ["a"]}, 'It leaves out "a", but "b" waits for it.'),
        ({"without": ["a", "b"]}, "leaves every step out"),
        ({"changes": [{"step": "z", "time": 1}]}, '"z" is not one of the steps it repeats'),
        ({"changes": [{"step": "a", "at": "Nest"}]}, "is no pass"),
        ({"changes": [{"step": "a", "time": 2}, {"step": "a", "to": 0}]}, 'name "a" twice'),
        ({"changes": [{"step": "a", "time": 2}], "without": ["a"]}, "leaves it out"),
        ({"swap": [{"from": "arm", "to": "x"}, {"from": "arm", "to": "y"}]}, '"arm" twice'),
        # A swap that only finds the reasons: the round would say Nest 2 and still go to nest 1.
        ({"swap": [{"from": "Nest 1", "to": "Nest 2"}]}, "only change words"),
        (
            {"swap": [{"from": "Goes", "to": "Arm 2"}, {"group": "arm", "from": 90, "to": 1}]}
            | {"changes": [{"step": "a", "start": {"first": True}}], "start": {"first": True}},
            "`start` counts for nothing",
        ),
    ],
)
def test_a_round_that_does_not_fit_says_why(change: dict[str, Any], said: str) -> None:
    cycle = _steps(("a", {"first": True}), ("b", {"after": "a"}))
    with pytest.raises(CycleError, match=re.escape(said)):
        repeat(cycle, {"first": "a", "last": "b", "rounds": [{"name": "2"} | change]})


def test_a_round_never_waits_for_a_round_after_it() -> None:
    cycle = _steps(("a", {"first": True}), ("b", {"first": True}))
    cycle[1]["time"] = 2
    own = [{"step": "a", "start": {"after": "a-3"}}, {"step": "b", "start": {"first": True}}]
    asked = {"first": "a", "last": "b", "rounds": [{"name": "2", "changes": own}, {"name": "3"}]}
    with pytest.raises(CycleError, match='Round "2": "a-2" waits for "a-3"'):
        repeat(cycle, asked)
    # A step of its own round, also one that comes later in it, or of a round before.
    own[0]["start"] = {"after": "b"}
    asked["rounds"][1]["changes"] = [{"step": "a", "start": {"after": "b-2"}}]
    assert [step["start"] for step in repeat(cycle, asked)][::2] == [
        {"after": "b-2"},
        {"after": "b-2"},
    ]


def test_a_swap_that_forgets_the_group_is_refused() -> None:
    cycle = _steps(("a", {"first": True}))
    cycle[0] |= {"group": "door-1", "why": "Opens Door 1 at Nest 1"}
    place = {"group": "door-1", "from": 90, "to": 45}
    words = [{"from": "Door 1", "to": "Door 2"}, {"from": "Nest 1", "to": "Nest 2"}]
    one: dict[str, Any] = {"name": "2", "swap": [*words, place]}
    asked = {"first": "a", "last": "a", "rounds": [one]}
    with pytest.raises(CycleError, match=r'"Door 1" is only in the reasons\. The steps still name'):
        repeat(cycle, asked)
    # The name the engineer sees counts too, not only the id.
    cycle[0]["group"] = place["group"] = "d1"
    with pytest.raises(CycleError, match='The steps still name "d1"'):
        repeat(cycle, asked, {"d1": "Door 1"})
    one["swap"].append({"from": "d1", "to": "d2"})
    [copied] = repeat(cycle, asked, {"d1": "Door 1"})
    assert (copied["group"], copied["to"]) == ("d2", 45)
    assert copied["why"] == "Opens Door 2 at Nest 2"
    # Words alone are fine when the round goes to another place in its changes.
    one |= {"swap": words[1:], "changes": [{"step": "a", "to": 10}]}
    assert repeat(cycle, asked)[0]["why"] == "Opens Door 1 at Nest 2"


def test_a_copy_of_a_step_the_engineer_set_has_a_reason_of_its_own() -> None:
    cycle = _steps(("a", {"first": True}), ("b", {"after": "a"}))
    cycle[0]["why"] = ENGINEER_WHY
    asked: dict[str, Any] = {"first": "a", "last": "b", "rounds": [{"name": "2"}]}
    with pytest.raises(CycleError, match='The engineer set "a" by hand'):
        repeat(cycle, asked)
    a, b = repeat(cycle, asked, why="Noch eine Runde.")
    assert (a["why"], b["why"]) == ("Noch eine Runde.", cycle[1]["why"])
    asked["rounds"][0]["changes"] = [{"step": "a", "why": "For plate 2."}]
    assert repeat(cycle, asked)[0]["why"] == "For plate 2."


def test_a_repeat_names_steps_that_are_there_in_order(conveyor: Conveyor, tmp_path: Path) -> None:
    server = _server(conveyor, tmp_path, waiting=True)
    rounds = [{"name": "2"}]
    asked = {"first": "s2", "last": "s1", "rounds": rounds}
    assert "stands before" in error(server, "change_steps", repeat=asked)
    assert 'no step "s9"' in error(server, "change_steps", repeat=asked | {"last": "s9"})
    assert "doesn't fit its shape" in error(server, "change_steps", repeat={"first": "s1"})
    # The steps it repeats may come in the same call.
    down = {"id": "s3", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s2"}}
    down |= {"time": 0.3, "why": "Down."}
    asked = {"first": "s1", "last": "s3", "rounds": rounds}
    _text(call(server, "change_steps", add=[down], repeat=asked))
    ids = [step["id"] for step in _handed_in(tmp_path)["cycle"]]
    assert ids == ["s1", "s2", "s3", "s1-2", "s2-2", "s3-2"]
    assert APPROVED["at"] not in json.dumps(_handed_in(tmp_path))


def test_a_cycle_may_wait_thousands_of_steps_deep() -> None:
    rows = [(f"s{at}", {"after": f"s{at + 1}"}) for at in range(4000)]
    times = timing(_steps(*rows, ("s4000", {"first": True})))
    assert times["s0"] == (4000, 4001)
