"""Kinora changes single steps of the cycle, and can't get past the engineer's approvals."""

from __future__ import annotations

import copy
import json
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import anyio
import pytest
from jsonschema import Draft202012Validator
from kinemate_toolbox.cycle import SAID_AT_ONCE, Cycle, approval_problems
from kinemate_worker.messages import write_json
from kinemate_worker.shapes import shape_problem
from mcp import Client
from test_hand_in import SHARED, _answer_later, _proposal
from toolbox_runs import call, conveyor_run, error, make_server_for

APPROVED = {"by": "Ada", "at": "2026-12-13T09:00:00.000Z"}


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict[str, Any]]:
    return conveyor_run(tmp_path_factory)


def _motion(proposal: dict[str, Any]) -> dict[str, Any]:
    """The motion the engineer saved from `proposal`, with its stopper step approved."""
    steps = []
    for found in proposal["cycle"]:
        step = found | {"by": "kinora", "guess": True}
        if found["do"] == "move":
            step |= {"profile": "air", "approved": APPROVED}
        steps.append(step)
    found = {key: proposal[key] for key in ("belts", "groups", "stations")}
    return {"format": 1, "fromProposal": "p001", **found, "steps": steps}


def _server(
    conveyor: tuple[Path, dict[str, Any]], folder: Path, waiting: bool = False, **changes: Any
) -> Any:
    """A run whose module saved the motion: proposal p001, accepted, its stopper approved. With
    `waiting`, a newer proposal p002 waits for the engineer, so step edits go into that draft."""
    proposal = _proposal(conveyor[1])
    for id in ("p001", "p002") if waiting else ("p001",):
        (folder / "proposals" / id).mkdir(parents=True)
        write_json(folder / "proposals" / id / "proposal.json", {"proposal": proposal})
    write_json(folder / "motion.json", _motion(proposal))
    paths = {name: str(folder / name) for name in ("motion.json", "proposals", "questions")}
    return make_server_for(
        conveyor[0],
        motion=paths["motion.json"],
        proposals=paths["proposals"],
        questions=paths["questions"],
        proposal=str(folder / "handed-in.json"),
        **changes,
    )


def _takes_changes(
    folder: Path,
    answer: str | None = "Accept",
    check: str | None = None,
    then: Callable[[], None] = lambda: None,
) -> list[dict[str, Any]]:
    """Answers every change handed in to `folder` with `answer`, and the helper's `check` of the
    motion after it, as the helper does once the change is in the motion or the engineer answered.
    `then` is what the helper writes before it answers. Gives the changes, in the order they
    came."""
    taken: list[dict[str, Any]] = []

    def take() -> None:
        seen: set[str] = set()
        while True:
            for found in sorted(folder.glob("*.change.json")) if folder.exists() else []:
                if found.name in seen:
                    continue
                seen.add(found.name)
                taken.append(json.loads(found.read_text(encoding="utf-8")))
                reply = found.with_name(found.name.replace(".change.", ".answer."))
                said = {"format": 1, "answer": answer}
                then()
                write_json(reply, said if check is None else said | {"check": check})
            time.sleep(0.05)

    threading.Thread(target=take, daemon=True).start()
    return taken


def _text(result: Any) -> str:
    assert not result.is_error, result.content
    return result.content[0].text


def _handed_in(folder: Path) -> dict[str, Any]:
    return json.loads((folder / "handed-in.json").read_text(encoding="utf-8"))


def test_finds_the_same_approval_problems_as_the_helper() -> None:
    shared = json.loads((SHARED / "approval-problems.json").read_text(encoding="utf-8"))
    for change in shared["changes"]:
        cycle, groups = copy.deepcopy(shared["cycle"]), copy.deepcopy(shared["groups"])
        for (at, key), value in change["sets"]:
            cycle[at][key] = value
        for (at, key), value in change.get("groupSets", []):
            groups[at][key] = value
        if "remove" in change:
            del cycle[change["remove"]]
        if "removeGroup" in change:
            del groups[change["removeGroup"]]
        allowed = change.get("allowed", [])
        problems = approval_problems(shared["steps"], cycle, allowed, shared["groups"], groups)
        assert problems == change["problems"]


def test_the_cycle_says_which_steps_are_approved(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    said = call(_server(conveyor, tmp_path), "cycle").structured_content
    assert said["cycle"] == "Saved by the engineer"
    assert said["cycleTime"] == 3.3
    run, stopper = said["steps"]
    assert run["approved"] is None and stopper["approved"] == APPROVED
    assert stopper["starts"] == 3 and stopper["profile"] == "air"


def test_the_cycle_is_the_restored_motion_not_a_proposal_from_before_the_restore(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path, waiting=True)
    assert call(server, "cycle").structured_content["cycle"] != "Saved by the engineer"
    # The engineer restores a version: p002 was handed in before that, so it waits no more.
    current = {"format": 1, "revision": "rev01", "newest": "rev01", "pastProposal": "p002"}
    write_json(tmp_path / "current.json", current)
    said = call(server, "cycle").structured_content
    assert said["cycle"] == "Saved by the engineer"
    assert said["steps"][1]["approved"] == APPROVED


def test_the_cycle_is_a_proposal_only_until_the_next_restore_or_update(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path, waiting=True)
    imported = {"format": 1, "revision": "rev02", "newest": "rev02"}
    # A plain import leaves the draft, and p002 has no mark, so its run started before the update.
    write_json(tmp_path / "current.json", imported)
    assert call(server, "cycle").structured_content["cycle"] != "Saved by the engineer"
    write_json(tmp_path / "current.json", imported | {"mark": "m1"})
    assert call(server, "cycle").structured_content["cycle"] == "Saved by the engineer"


def test_the_cycle_is_the_one_of_a_switch_that_is_still_being_written(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    motion = json.loads((tmp_path / "motion.json").read_text(encoding="utf-8"))
    motion["steps"][0]["time"] += 1
    rest = {"look": {"format": 1}, "placement": {"format": 1}}
    current = {
        "format": 1,
        "revision": "rev01",
        "newest": "rev01",
        "machine": {"motion": motion} | rest,
    }
    write_json(tmp_path / "current.json", current)
    assert call(server, "cycle").structured_content["cycleTime"] == 4.3


def test_a_change_to_the_saved_motion_goes_to_the_engineer_with_only_the_steps_it_touches(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    changes = [
        {"step": "s1", "time": 2.5, "why": "The belt is faster."},
        {"step": "s2", "start": {"after": "s1", "wait": 0.1}, "why": "Waits for the pallet."},
    ]
    said = _text(call(server, "change_steps", changes=changes))
    assert said == "Done. It is on the engineer's timeline now."
    [change] = taken
    assert shape_problem("ToolboxChange", change) is None
    assert change["why"] == "The belt is faster. Waits for the pallet."
    assert [found["id"] for found in change["steps"]] == ["s1", "s2"]
    assert change["steps"][0]["step"]["time"] == 2.5
    assert change["steps"][1]["step"]["start"] == {"after": "s1", "wait": 0.1}
    assert change["steps"][1]["step"]["profile"] == "air"
    assert "allowed" not in change
    # Never a whole proposal over the engineer's motion.
    assert not (tmp_path / "handed-in.json").exists()
    # A step added, and one that can't go because another waits for it.
    back = {"id": "s3", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s2"}}
    back |= {"time": 0.3, "why": "Lets the pallet go."}
    _text(call(server, "change_steps", add=[back]))
    assert taken[1]["steps"] == [{"id": "s3", "step": back}]
    assert taken[1]["why"] == "Lets the pallet go."
    assert 'There is no step "s9"' in error(server, "change_steps", remove=["s9"])
    assert 'waits for "s1", which is not a step' in error(server, "change_steps", remove=["s1"])
    assert len(taken) == 2


def test_a_rejected_change_or_one_that_cant_be_made_says_so(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    _takes_changes(tmp_path / "questions", "Reject")
    faster = [{"step": "s1", "time": 2, "why": "Faster belt."}]
    assert (
        _text(call(server, "change_steps", changes=faster)) == "The engineer rejected this change."
    )
    other = tmp_path / "other"
    other.mkdir()
    server = _server(conveyor, other)
    _takes_changes(other / "questions", "The step changed since.")
    said = _text(call(server, "change_steps", changes=faster))
    assert said == "Nothing changed: The step changed since."


def test_refuses_to_change_an_approved_step_until_the_engineer_allows_it(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    faster = [{"step": "s2", "time": 0.2, "why": "Faster."}]
    message = error(server, "change_steps", changes=faster)
    assert message.endswith(
        "Nothing changed. Fix these, then try again:\n"
        '- Step "s2" is approved by the engineer. You may only move its start, not change "time". '
        "Ask first with ask_to_change_approved."
    )
    assert taken == []
    assert "can't remove it" in error(server, "change_steps", remove=["s2"])
    whole = _proposal(conveyor[1])
    whole["cycle"][1]["to"] = 10
    assert 'not change "to"' in error(server, "submit_proposal", proposal=whole)

    asked = _answer_later(tmp_path / "questions", "Allow")
    ask = {"step": "s2", "change": {"time": 0.2}, "why": "The pallet is light."}
    result = call(server, "ask_to_change_approved", **ask)
    assert "The engineer allowed it" in result.content[0].text
    question = json.loads(asked[0].read_text(encoding="utf-8"))
    assert question["options"] == ["Allow", "Deny"]
    # The question goes out as facts: the helper puts it into words, in the engineer's language.
    assert question["approved"] == {
        "step": {"do": "move", "name": "Stopper 1", "turns": False, "to": 25},
        "changes": [{"what": "time", "from": 0.3, "to": 0.2}],
        "why": "The pallet is light.",
    }
    # A change that can't be is refused at once. The engineer never waits on it, and Kinora never
    # hears that they said no.
    for change, why_not in (
        ({"time": "fast"}, "can't be asked for"),
        ({"profile": {"speedUp": 0.6, "slowDown": 0.6}}, "more than the whole move"),
        ({"axis": [0, 0, 0]}, "a direction of zero"),
    ):
        wrong = ask | {"change": change}
        assert why_not in error(server, "ask_to_change_approved", **wrong)
    # Only the change allowed goes through, and the change says the engineer allowed it.
    assert "not change" in error(server, "change_steps", changes=[faster[0] | {"time": 0.1}])
    _text(call(server, "change_steps", changes=faster))
    assert taken[-1]["allowed"] == [{"id": "s2", "at": APPROVED["at"]}]


def test_an_allow_counts_only_for_the_approval_the_engineer_saw(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    _answer_later(tmp_path / "questions", "Allow")
    call(server, "ask_to_change_approved", step="s2", change={"time": 0.2}, why="Light.")
    # The engineer approves the step again before Kinora makes the change.
    motion = json.loads((tmp_path / "motion.json").read_text(encoding="utf-8"))
    motion["steps"][1]["approved"] = APPROVED | {"at": "2026-12-14T09:00:00.000Z"}
    write_json(tmp_path / "motion.json", motion)
    faster = [{"step": "s2", "time": 0.2, "why": "Light."}]
    assert 'not change "time"' in error(server, "change_steps", changes=faster)
    assert taken == []


def test_an_earlier_allowed_draft_lets_no_other_profile_through(
    conveyor: tuple[Path, dict[str, Any]],
) -> None:
    proposal = _proposal(conveyor[1])
    saved = _motion(proposal)
    stopper = next(group for group in proposal["groups"] if group["id"] == "stop1")
    longer = [
        group | {"travel": stopper["travel"] + 5} if group is stopper else group
        for group in proposal["groups"]
    ]
    # An earlier draft took the allowed travel and names no profile, so it keeps "air".
    earlier = proposal | {"groups": longer, "allowed": [{"id": "s2", "at": APPROVED["at"]}]}
    cycle = Cycle(saved, earlier, True)
    assert cycle.allowed(earlier) == [{"id": "s2", "at": APPROVED["at"]}]
    smooth = [
        step | {"profile": "smooth"} if step["id"] == "s2" else step for step in earlier["cycle"]
    ]
    assert cycle.allowed(earlier | {"cycle": smooth}) == []


def test_the_group_under_an_approved_step_changes_only_once_the_engineer_allows_it(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    whole = _proposal(conveyor[1])
    stopper = next(group for group in whole["groups"] if group["id"] == "stop1")
    travel = stopper["travel"]
    stopper["travel"] = travel + 5
    assert 'its group\'s "travel"' in error(server, "submit_proposal", proposal=whole)
    origin = {"step": "s2", "change": {"origin": [0, 0, 0]}, "why": "It turns."}
    assert "is a slide" in error(server, "ask_to_change_approved", **origin)
    asked = _answer_later(tmp_path / "questions", "Allow")
    ask = {"step": "s2", "change": {"travel": travel + 5}, "why": "It goes further."}
    call(server, "ask_to_change_approved", **ask)
    question = json.loads(asked[0].read_text(encoding="utf-8"))["approved"]
    assert question["changes"] == [{"what": "travel", "from": travel, "to": travel + 5}]
    stopper["travel"] = travel + 10
    assert 'its group\'s "travel"' in error(server, "submit_proposal", proposal=whole)
    stopper["travel"] = travel + 5
    assert not call(server, "submit_proposal", proposal=whole).is_error
    assert _handed_in(tmp_path)["allowed"] == [{"id": "s2", "at": APPROVED["at"]}]


def test_a_step_the_engineer_lets_go_may_take_its_group_along(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    whole = _proposal(conveyor[1])
    without = whole | {"cycle": whole["cycle"][:1], "groups": []}
    assert "can't remove it" in error(server, "submit_proposal", proposal=without)
    _answer_later(tmp_path / "questions", "Allow")
    call(server, "ask_to_change_approved", step="s2", change={"remove": True}, why="No stopper.")
    _text(call(server, "submit_proposal", proposal=without))
    yes = [{"id": "s2", "at": APPROVED["at"]}]
    assert _handed_in(tmp_path) == without | {"allowed": yes}
    # A later draft may take the group along too, once an earlier one took out the step alone.
    earlier = whole | {"cycle": whole["cycle"][:1], "allowed": yes}
    assert Cycle(_motion(whole), earlier, True).allowed(without) == yes


def test_a_group_stays_while_another_approved_step_moves_it(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    whole = _proposal(conveyor[1])
    down = {"id": "s3", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s1"}}
    whole["cycle"].append(down | {"time": 0.3, "why": "Lets the pallet go."})
    whole["cycle"][1]["start"] = {"after": "s3"}
    write_json(tmp_path / "motion.json", _motion(whole))
    _answer_later(tmp_path / "questions", "Allow")
    call(server, "ask_to_change_approved", step="s2", change={"remove": True}, why="It stays down.")
    del whole["cycle"][1]
    longer = whole["groups"][0] | {"travel": whole["groups"][0]["travel"] + 5}
    refused = error(server, "submit_proposal", proposal=whole | {"groups": [longer]})
    assert 'Step "s3" is approved' in refused and 'Step "s2"' not in refused
    _text(call(server, "submit_proposal", proposal=whole))


def _whole_cell(truth: dict[str, Any]) -> dict[str, Any]:
    """The first stopper's proposal, with a turning arm, a pallet that has two copies and a carton,
    and steps that move and pass them."""
    whole = _proposal(truth)
    [belt], [stopper] = whole["belts"], whole["groups"]
    sure = {"evidence": "Seen", "sure": "high", "parts": belt["parts"]}
    copies = [
        {"id": "pallet-2", "name": "Second pallet", "at": "Station 1"},
        {"id": "pallet-3", "at": "Station 1"},
    ]
    whole["groups"] = [
        stopper | {"modelledAt": stopper["travel"]},
        {"id": "arm", "name": "Arm", "kind": "turn", "axis": [0, 1, 0], "origin": [0, 0, 0]}
        | {"travel": 90, "modelledAt": 0}
        | sure,
        {"id": "pallet", "name": "Pallet", "kind": "carried", "on": "top", "copies": copies} | sure,
        {"id": "carton", "name": "Carton", "kind": "carried"} | sure,
    ]
    whole["cycle"] += [
        {"id": "s3", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s1", "wait": 0.5}}
        | {"time": 0.3, "why": "Lets the pallet go."},
        {"id": "s4", "do": "move", "group": "arm", "to": 90, "start": {"after": "s2"}}
        | {"time": 1, "why": "Swings out."},
        {"id": "s5", "do": "pass", "thing": "pallet-2", "to": "away", "start": {"after": "s4"}}
        | {"time": 1, "why": "Leaves."},
        {"id": "s6", "do": "pass", "thing": "carton", "to": "pallet-3", "start": {"after": "s4"}}
        | {"time": 1, "why": "Is set on its pallet."},
    ]
    return whole


def _cell_server(
    conveyor: tuple[Path, dict[str, Any]], folder: Path, approved: str, **changes: Any
) -> Any:
    """A run on the cell of `_whole_cell`, saved, with only the step `approved` approved."""
    server = _server(conveyor, folder, **changes)
    motion = _motion(_whole_cell(conveyor[1]))
    for step in motion["steps"]:
        step.pop("approved", None)
        if step["id"] == approved:
            step["approved"] = APPROVED
    assert shape_problem("SavedMotion", motion) is None
    write_json(folder / "motion.json", motion)
    return server


@pytest.mark.parametrize(
    ("step", "said"),
    [
        ("s5", {"do": "pass", "name": "Second pallet", "to": "away", "onto": False}),
        # A copy with no name of its own is called after its pallet, as on the timeline.
        ("s6", {"do": "pass", "name": "Carton", "to": "Pallet (copy 2)", "onto": True}),
    ],
)
def test_a_copy_goes_by_its_name_in_the_question_and_in_the_cycle(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path, step: str, said: dict[str, Any]
) -> None:
    server = _cell_server(conveyor, tmp_path, step)
    asked = _answer_later(tmp_path / "questions", "Deny")
    call(server, "ask_to_change_approved", step=step, change={"time": 2}, why="Slower.")
    question = json.loads(asked[0].read_text(encoding="utf-8"))
    assert question["approved"]["step"] == said
    rows = call(server, "cycle").structured_content["steps"]
    assert [row["name"] for row in rows if row["id"] == step] == [said["name"]]


@pytest.mark.parametrize(
    ("step", "change", "why_not"),
    [
        ("s2", {"to": 999}, 'move "stop1" to 999, past its travel of 25.'),
        ("s2", {"travel": 20}, 'move "stop1" to 25, past its travel of 20.'),
        ("s2", {"to": -5}, "less than the minimum of 0"),
        ("s2", {"to": "Station 1"}, "is not of type 'number'"),
        ("s4", {"travel": 0}, "less than or equal to the minimum of 0"),
        ("s5", {"to": "pallet-2"}, 'pass "pallet-2" to itself.'),
        ("s5", {"to": "The arm"}, "does not match"),
    ],
    ids=["past travel", "less travel", "below 0", "a station", "no travel", "itself", "no id"],
)
def test_the_engineer_is_never_asked_to_allow_a_change_that_cant_be_made(
    conveyor: tuple[Path, dict[str, Any]],
    tmp_path: Path,
    step: str,
    change: dict[str, Any],
    why_not: str,
) -> None:
    server = _cell_server(conveyor, tmp_path, step, answerWithin=0.5)
    refused = error(server, "ask_to_change_approved", step=step, change=change, why="Better.")
    assert "This change can't be asked for: " in refused and why_not in refused
    assert not list((tmp_path / "questions").glob("*"))


STATION_2 = {"name": "Station 2", "at": [0, 900, 0]}


@pytest.mark.parametrize(
    ("step", "change", "mend"),
    [
        # The arm waits for another step than the one that goes, or the stopper goes down later.
        ("s2", {"remove": True}, lambda whole: whole["cycle"][-3].update(start={"after": "s1"})),
        ("s2", {"time": 1}, lambda whole: whole["cycle"][2].update(start={"after": "s2"})),
        ("s4", {"to": 180}, lambda whole: whole["groups"][1].update(spins=True)),
        ("s2", {"to": 20, "travel": 20}, lambda whole: whole["groups"][0].update(modelledAt=20)),
        # The draft brings the station or the gripper the change names.
        ("s1", {"to": "Station 2"}, lambda whole: whole["stations"].append(STATION_2)),
        ("s5", {"at": "Station 2"}, lambda whole: whole["stations"].append(STATION_2)),
        (
            "s5",
            {"to": "gripper"},
            lambda whole: whole["groups"].append(whole["groups"][0] | {"id": "gripper"}),
        ),
    ],
    ids=["remove", "time", "spins", "travel", "station", "at", "holder"],
)
def test_the_engineer_is_asked_when_the_rest_of_the_cycle_can_change_to_fit(
    conveyor: tuple[Path, dict[str, Any]],
    tmp_path: Path,
    step: str,
    change: dict[str, Any],
    mend: Callable[[dict[str, Any]], None],
) -> None:
    server = _cell_server(conveyor, tmp_path, step)
    _answer_later(tmp_path / "questions", "Allow")
    said = call(server, "ask_to_change_approved", step=step, change=change, why="Better.")
    assert _text(said).startswith("The engineer allowed it.")
    whole = _whole_cell(conveyor[1])
    found = next(found for found in whole["cycle"] if found["id"] == step)
    found.update({key: value for key, value in change.items() if key in ("to", "at", "time")})
    if "travel" in change:
        whole["groups"][0]["travel"] = change["travel"]
    if "remove" in change:
        whole["cycle"].remove(found)
    # Alone the change doesn't fit yet, and with the rest it does.
    assert "Not handed in." in error(server, "submit_proposal", proposal=whole)
    mend(whole)
    _text(call(server, "submit_proposal", proposal=whole))
    assert _handed_in(tmp_path)["allowed"] == [{"id": step, "at": APPROVED["at"]}]


def _second_cycle(folder: Path) -> dict[str, Any]:
    """Gives the module of `_server` a second cycle, c2, with one slower step, and gives it."""
    motion = json.loads((folder / "motion.json").read_text(encoding="utf-8"))
    shared = {key: motion[key] for key in ("belts", "groups", "stations")}
    first = {"id": "c1", "fromProposal": "p001", "steps": motion["steps"]}
    second = {"id": "c2", "name": "Reject", "steps": [motion["steps"][0] | {"time": 9}]}
    write_json(folder / "motion.json", {"format": 2, **shared, "cycles": [first, second]})
    return second


def test_a_run_reads_and_changes_only_the_cycle_it_is_about(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    # A draft for the first cycle waits. It is none of the second one's.
    first = _server(conveyor, tmp_path, waiting=True)
    second = _server(conveyor, tmp_path / "other", cycle="c2")
    for folder in (tmp_path, tmp_path / "other"):
        _second_cycle(folder)
    seen = json.loads(_text(call(second, "cycle")))
    assert [step["time"] for step in seen["steps"]] == [9]
    assert seen["cycle"] == "Saved by the engineer"
    assert (
        json.loads(_text(call(first, "cycle")))["cycle"] == "Your draft, waiting for the engineer"
    )
    taken = _takes_changes(tmp_path / "other" / "questions")
    call(second, "change_steps", changes=[{"step": "s1", "time": 8, "why": "Faster."}])
    assert [found["step"]["time"] for found in taken[0]["steps"]] == [8]


def test_a_draft_waits_only_in_the_cycle_it_is_for(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path, waiting=True, cycle="c2")
    _second_cycle(tmp_path)
    assert json.loads(_text(call(server, "cycle")))["cycle"] == "Saved by the engineer"
    draft = tmp_path / "proposals" / "p002" / "proposal.json"
    write_json(draft, json.loads(draft.read_text(encoding="utf-8")) | {"cycle": "c2"})
    assert (
        json.loads(_text(call(server, "cycle")))["cycle"] == "Your draft, waiting for the engineer"
    )


def test_a_proposal_keeps_what_another_cycle_moves(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    _second_cycle(tmp_path)
    proposal = _proposal(conveyor[1])
    belt = proposal["belts"][0]["id"]
    text = json.dumps(proposal).replace(f'"{belt}"', '"another"')
    refused = error(server, "submit_proposal", proposal=json.loads(text))
    assert f'"{belt}"' in refused and "Keep its id for its parts." in refused
    assert not call(server, "submit_proposal", proposal=proposal).is_error


def test_a_proposal_keeps_what_moves_along_in_another_cycle() -> None:
    def thing(id: str, kind: str, **more: Any) -> dict[str, Any]:
        return {"id": id, "name": id, "kind": kind, "parts": [f"M/{id}"]} | more

    belts = [{"id": "belt", "name": "belt", "parts": ["M/belt"]}]
    groups = [
        thing("pallet", "carried", on="belt"),
        thing("part", "carried", on="pallet"),
        thing("pulley", "turn", drivenBy={"belt": "belt", "diameter": 60}),
        thing("arm", "turn"),
        thing("jaw", "slide", on="arm", carries={"from": 0}),
    ]
    saved = {"belts": belts, "groups": groups}

    def told(steps: list[dict[str, Any]]) -> list[str]:
        """The things a proposal that gives every part another id must keep for a cycle."""
        renamed = [found | {"id": f"new-{found['id']}"} for found in (*belts, *groups)]
        problems = Cycle(saved, None, False, {}, [steps]).sharing_problems(
            {"belts": [], "groups": renamed}
        )
        return [problem.split('"')[1] for problem in problems]

    assert told([{"do": "run", "belt": "belt"}]) == ["belt", "pallet", "part", "pulley"]
    assert told([{"do": "move", "group": "arm"}]) == ["arm", "jaw", "pallet", "part"]
    assert told([{"do": "move", "group": "pallet"}]) == ["pallet", "part"]


def test_a_run_about_a_deleted_cycle_says_so(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path, cycle="c2")
    assert "deleted the cycle" in error(server, "cycle")


def test_while_a_draft_waits_step_edits_go_into_it(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path, waiting=True)
    changes = [{"step": "s1", "time": 2.5, "why": "The belt is faster."}]
    said = _text(call(server, "change_steps", changes=changes))
    assert said == "Done. The engineer sees it on the timeline as your draft."
    assert [step["time"] for step in _handed_in(tmp_path)["cycle"]] == [2.5, 0.3]
    # The next edit starts from this draft, which the helper hasn't saved yet.
    call(server, "change_steps", changes=[{"step": "s2", "start": {"first": True}, "why": "Now."}])
    assert _handed_in(tmp_path)["cycle"][0]["time"] == 2.5
    back = {"id": "s3", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s2"}}
    back |= {"time": 0.3, "why": "Lets the pallet go."}
    assert not call(server, "change_steps", add=[back]).is_error
    assert [step["id"] for step in _handed_in(tmp_path)["cycle"]] == ["s1", "s2", "s3"]
    assert "already" in error(server, "change_steps", add=[back])
    assert not call(server, "change_steps", remove=["s3"], why="Not needed.").is_error
    assert [step["id"] for step in _handed_in(tmp_path)["cycle"]] == ["s1", "s2"]
    # An approved step's allowed change stays in later drafts.
    _answer_later(tmp_path / "questions", "Allow")
    call(server, "ask_to_change_approved", step="s2", change={"time": 0.2}, why="Light.")
    _text(call(server, "change_steps", changes=[{"step": "s2", "time": 0.2, "why": "Light."}]))
    call(server, "change_steps", changes=[{"step": "s1", "time": 2, "why": "Faster belt."}])
    assert _handed_in(tmp_path)["allowed"] == [{"id": "s2", "at": APPROVED["at"]}]
    assert "hasn't taken your draft" in error(
        server, "propose_see_through", step="s2", parts=["x"], why="Hidden."
    )


def test_deny_keeps_the_step(conveyor: tuple[Path, dict[str, Any]], tmp_path: Path) -> None:
    server = _server(conveyor, tmp_path)
    _answer_later(tmp_path / "questions", "Deny")
    result = call(
        server, "ask_to_change_approved", step="s2", change={"remove": True}, why="Not needed."
    )
    assert result.content[0].text == "The engineer kept this step as it is. Skip it."
    assert "can't remove it" in error(server, "change_steps", remove=["s2"])
    assert "isn't approved" in error(
        server, "ask_to_change_approved", step="s1", change={"time": 1}, why="Faster."
    )


def test_proposes_parts_to_see_through_on_a_saved_step(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    parts = _proposal(conveyor[1])["belts"][0]["parts"][:2]
    said = _text(
        call(server, "propose_see_through", step="s2", parts=parts, why="The belt hides it.")
    )
    assert said.startswith("Proposed.")
    assert taken == [
        {"format": 1, "why": "The belt hides it.", "seeThrough": {"step": "s2", "parts": parts}}
    ]
    assert shape_problem("ToolboxChange", taken[0]) is None
    assert "no path in the part list" in error(
        server, "propose_see_through", step="s2", parts=["Nowhere/Part"], why="Hidden."
    )
    assert 'There is no step "s9"' in error(
        server, "propose_see_through", step="s9", parts=parts, why="Hidden."
    )


def test_plays_and_chooses_steps_on_the_page_without_changing_anything(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    assert _text(call(server, "play", start=3, end=3.3)) == "Playing 3 to 3.3 s on the page."
    assert _text(call(server, "play")) == "Playing 0 to 3.3 s on the page."
    assert "an end after it" in error(server, "play", start=2, end=1)
    assert "start before that" in error(server, "play", start=9)
    assert _text(call(server, "select_steps", steps=["s1", "s2"])) == "Chosen on the timeline."
    assert 'There is no step "s9"' in error(server, "select_steps", steps=["s9"])
    assert not (tmp_path / "questions").exists() or not list((tmp_path / "questions").iterdir())


def test_changes_how_one_group_carries_or_is_mounted_through_the_same_change_path(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    pushes = {"carries": {"from": 10, "way": "pushes"}}
    said = call(server, "change_group", id="stop1", change=pushes, why="It pushes the part.")
    assert _text(said) == "Done. It is on the engineer's timeline now."
    [change] = taken
    assert change == {
        "format": 1,
        "why": "It pushes the part.",
        "groups": [{"id": "stop1"} | pushes],
    }
    assert shape_problem("ToolboxChange", change) is None
    assert not (tmp_path / "handed-in.json").exists()
    # The same checks as a proposal: nothing is handed in for a wrong change.
    far = {"carries": {"from": 99}}
    assert "past its travel" in error(server, "change_group", id="stop1", change=far, why="?")
    belt = {"on": "top"}
    message = error(server, "change_group", id="stop1", change=belt, why="?")
    assert '"stop1" is mounted on "top", which is not a slide or turn.' in message
    assert 'There is no group or belt "lift"' in error(
        server, "change_group", id="lift", change=pushes, why="?"
    )
    assert "Say what to change" in error(server, "change_group", id="stop1", change={}, why="?")
    assert '"stop1" is a slide group, so "travel" can\'t be changed on it' in error(
        server, "change_group", id="stop1", change={"travel": 5}, why="?"
    )
    assert len(taken) == 1
    # A belt can be mounted on a slide, but it carries nothing.
    said = call(server, "change_group", id="top", change={"on": "stop1"}, why="On the lift.")
    assert _text(said) == "Done. It is on the engineer's timeline now."
    assert taken[1]["groups"] == [{"id": "top", "on": "stop1"}]
    message = error(server, "change_group", id="top", change={"carries": {"from": 1}}, why="?")
    assert '"top" is a belt, so "carries" can\'t be changed on it.' in message
    assert 'Change "on" or "speed"' in message


def test_while_a_draft_waits_a_group_change_goes_into_it(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path, waiting=True)
    lifts = {"carries": {"from": 5}}
    said = call(server, "change_group", id="stop1", change=lifts, why="It lifts the pallet.")
    assert _text(said) == "Done. The engineer sees it on the timeline as your draft."
    assert _handed_in(tmp_path)["groups"][0]["carries"] == {"from": 5}
    # Null clears it again.
    call(server, "change_group", id="stop1", change={"carries": None}, why="It only stops.")
    assert "carries" not in _handed_in(tmp_path)["groups"][0]


def test_gives_belts_speeds_and_groups_start_places_and_hands_back_the_check(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    check = tmp_path / "check.txt"
    check.write_text("What holds what:\n- Nothing is carried.", encoding="utf-8")
    server = _server(conveyor, tmp_path, check=str(check))
    after = "Wrong: Stopper 1 jumps from 0 to 5 mm at the end of the cycle."
    taken = _takes_changes(tmp_path / "questions", check=after)
    said = call(server, "change_group", id="top", change={"speed": 200}, why="200 mm/s.")
    assert _text(said) == f"Done. It is on the engineer's timeline now.\n\n{after}"
    up = {"startsAt": 1}
    call(server, "change_group", id="stop1", change=up, why="The stopper starts up.")
    assert [change["groups"] for change in taken] == [
        [{"id": "top", "speed": 200}],
        [{"id": "stop1"} | up],
    ]
    assert all(shape_problem("ToolboxChange", change) is None for change in taken)
    assert call(server, "cycle").structured_content["check"] == check.read_text(encoding="utf-8")
    # Each kind takes only its own fields, and the checks of a proposal still hold.
    assert '"stop1" is a slide group, so "speed" can\'t be changed on it' in error(
        server, "change_group", id="stop1", change={"speed": 1}, why="?"
    )
    copies = {"copies": [{"id": "stop2", "at": "Station 1"}]}
    assert '"stop1" is a slide group, so "copies" can\'t be changed on it' in error(
        server, "change_group", id="stop1", change=copies, why="?"
    )
    far = {"startsAt": 99}
    assert "past its travel" in error(server, "change_group", id="stop1", change=far, why="?")
    assert len(taken) == 2


def _long_cycle(folder: Path, steps: int) -> list[str]:
    """Makes the saved motion `steps` steps long, one after another, and gives their ids."""
    motion = json.loads((folder / "motion.json").read_text(encoding="utf-8"))
    move = next(step for step in motion["steps"] if step["do"] == "move")
    first = move | {"id": "s0", "start": {"first": True}}
    rest = [move | {"id": f"s{at}", "start": {"after": f"s{at - 1}"}} for at in range(1, steps)]
    motion["steps"] = [first, *rest]
    write_json(folder / "motion.json", motion)
    return [step["id"] for step in motion["steps"]]


def test_a_long_cycle_comes_in_several_answers_with_the_check_first(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    check = tmp_path / "check.txt"
    check.write_text("What holds what:\n- Wrong: two boxes in one place.", encoding="utf-8")
    server = _server(conveyor, tmp_path, check=str(check))
    ids = _long_cycle(tmp_path, 800)
    first = call(server, "cycle")
    said = first.structured_content
    assert next(iter(said)) == "check" and "Wrong" in said["check"]
    assert said["cycleTime"] > 0 and said["groups"]
    got: list[str] = []
    after = ""
    while True:
        answer = call(server, "cycle", after=after)
        assert len(_text(answer)) <= SAID_AT_ONCE
        said = answer.structured_content
        got += [step["id"] for step in said["steps"]]
        if "goesOn" not in said:
            break
        after = got[-1]
        assert said["goesOn"].endswith(f'call cycle with `after` "{after}" for them.')
    assert got == ids
    assert 'There is no step "gone"' in error(server, "cycle", after="gone")


def test_a_very_long_check_says_what_is_wrong_first(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    fine = [f"- Box {at} is on the belt. {'x' * 100}" for at in range(1000)]
    long = "\n".join(["What holds what:", *fine, "- Wrong: box 7 jumps."])
    check = tmp_path / "check.txt"
    check.write_text(long, encoding="utf-8")
    server = _server(conveyor, tmp_path, check=str(check))
    _takes_changes(tmp_path / "questions", check=long)
    told = call(server, "change_group", id="top", change={"speed": 200}, why="200 mm/s.")
    for said in (call(server, "cycle").structured_content["check"], _text(told)):
        assert "What holds what:\n- Wrong: box 7 jumps.\n- Box 0 is" in said
        assert said.endswith("more lines are left out here, 0 of them Wrong.")
        assert len(said) < SAID_AT_ONCE


def _tool_shapes(conveyor: tuple[Path, dict[str, Any]], tmp_path: Path) -> dict[str, Any]:
    async def tools() -> Any:
        async with Client(_server(conveyor, tmp_path)) as client:
            return {tool.name: tool.input_schema for tool in (await client.list_tools()).tools}

    return anyio.run(tools)


def test_every_list_in_a_tool_shape_says_its_items(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    # Gemini's models refuse a list given only item by item, such as a point [x, y, z].
    def lists(shape: Any, at: str) -> list[str]:
        if isinstance(shape, list):
            return [found for item in shape for found in lists(item, at)]
        if not isinstance(shape, dict):
            return []
        bad = (
            [at]
            if shape.get("type") == "array" and not isinstance(shape.get("items"), dict)
            else []
        )
        return bad + [
            found for key, value in shape.items() for found in lists(value, f"{at}.{key}")
        ]

    shapes = _tool_shapes(conveyor, tmp_path)
    assert [found for name, shape in shapes.items() for found in lists(shape, name)] == []
    point = shapes["suggest_tour"]["properties"]["shots"]["items"]["properties"]["from"]
    assert {key: point[key] for key in ("minItems", "maxItems")} == {"minItems": 3, "maxItems": 3}


def test_a_run_may_go_to_a_station_by_name(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    shapes = _tool_shapes(conveyor, tmp_path)
    change = shapes["change_steps"]["properties"]["changes"]["items"]
    Draft202012Validator(change).validate({"step": "s1", "to": "Station 1", "why": "Further."})
    approved = shapes["ask_to_change_approved"]["properties"]["change"]
    Draft202012Validator(approved).validate({"to": "Station 1"})


def test_a_tour_waits_only_for_steps_the_cycle_has_and_follows_only_what_it_moves(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    shot = {"title": "Stopper", "from": [1, -1, 1], "move": "push", "seconds": 4}
    whole = {**shot, "title": "The line", "move": "orbit"}
    said = call(server, "suggest_tour", shots=[whole, {**shot, "step": "s2"}])
    assert not said.is_error, said.content
    refused = error(server, "suggest_tour", shots=[whole, {**shot, "step": "s9"}])
    assert 'waits for step "s9"' in refused and "s1, s2" in refused
    # A camera may follow a group of the cycle, such as the stopper, or a part inside one, and
    # nothing else: not a part that stands still.
    clear = call(server, "tour_guide").structured_content["example"]["camera"]
    group = _proposal(conveyor[1])["groups"][0]
    follows = {**shot, "step": "s2", "camera": {"start": clear, "end": clear}}
    for follow in (group["id"], group["parts"][0]):
        camera = {**follows["camera"], "follow": follow}
        said = call(server, "suggest_tour", shots=[whole, {**follows, "camera": camera}])
        assert not said.is_error, said.content
    # The sub-assembly that holds the stopper holds still parts too.
    still = group["parts"][0].rsplit("/", 1)[0]
    for follow in ("nowhere", still):
        lost = {**follows, "camera": {**follows["camera"], "follow": follow}}
        refused = error(server, "suggest_tour", shots=[whole, lost])
        assert f'follows "{follow}"' in refused and "the path of a part inside" in refused


@pytest.mark.parametrize("held", [{"look": {"format": 1}}, {"motion": {"format": 1}}, []])
def test_a_damaged_current_json_leaves_the_saved_motion(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path, held: Any
) -> None:
    server = _server(conveyor, tmp_path)
    before = call(server, "cycle").structured_content["cycleTime"]
    current = {"format": 1, "revision": "rev01", "newest": "rev01", "machine": held}
    write_json(tmp_path / "current.json", current)
    assert call(server, "cycle").structured_content["cycleTime"] == before
