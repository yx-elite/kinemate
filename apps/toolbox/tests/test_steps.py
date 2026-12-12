"""Kinora changes single steps of the cycle, and can't get past the engineer's approvals."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest
from kinemate_toolbox.cycle import approval_problems
from kinemate_worker.messages import write_json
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


def _server(conveyor: tuple[Path, dict[str, Any]], folder: Path, **changes: Any) -> Any:
    """A run whose module saved the motion: proposal p001, accepted, its stopper approved."""
    proposal = _proposal(conveyor[1])
    (folder / "proposals" / "p001").mkdir(parents=True)
    write_json(folder / "proposals" / "p001" / "proposal.json", {"proposal": proposal})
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


def _handed_in(folder: Path) -> dict[str, Any]:
    return json.loads((folder / "handed-in.json").read_text(encoding="utf-8"))


def test_finds_the_same_approval_problems_as_the_helper() -> None:
    shared = json.loads((SHARED / "approval-problems.json").read_text(encoding="utf-8"))
    for change in shared["changes"]:
        cycle = copy.deepcopy(shared["cycle"])
        for (at, key), value in change["sets"]:
            cycle[at][key] = value
        if "remove" in change:
            del cycle[change["remove"]]
        problems = approval_problems(shared["steps"], cycle, change.get("allowed", []))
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


def test_changes_only_the_named_steps_and_may_move_an_approved_start(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    changes = [
        {"step": "s1", "time": 2.5, "why": "The belt is faster."},
        {"step": "s2", "start": {"after": "s1", "wait": 0.1}, "why": "Waits for the pallet."},
    ]
    result = call(server, "change_steps", changes=changes)
    assert not result.is_error, result.content
    handed = _handed_in(tmp_path)
    assert [step["time"] for step in handed["cycle"]] == [2.5, 0.3]
    assert handed["cycle"][1]["start"] == {"after": "s1", "wait": 0.1}
    assert handed["cycle"][1]["profile"] == "air"
    assert "allowed" not in handed
    # The next edit starts from this draft, which the helper hasn't saved yet.
    call(server, "change_steps", changes=[{"step": "s1", "time": 2, "why": "Faster still."}])
    assert _handed_in(tmp_path)["cycle"][0]["time"] == 2
    assert _handed_in(tmp_path)["cycle"][1]["start"] == {"after": "s1", "wait": 0.1}


def test_refuses_to_change_an_approved_step_until_the_engineer_allows_it(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    faster = [{"step": "s2", "time": 0.2, "why": "Faster."}]
    message = error(server, "change_steps", changes=faster)
    assert message.endswith(
        "Nothing changed. Fix these, then try again:\n"
        '- Step "s2" is approved by the engineer. You may only move its start, not change "time". '
        "Ask first with ask_to_change_approved."
    )
    assert not (tmp_path / "handed-in.json").exists()
    assert "can't remove it" in error(server, "remove_step", step="s2")
    whole = _proposal(conveyor[1])
    whole["cycle"][1]["to"] = 10
    assert 'not change "to"' in error(server, "submit_proposal", proposal=whole)

    asked = _answer_later(tmp_path / "questions", "Allow")
    ask = {"step": "s2", "change": {"time": 0.2}, "why": "The pallet is light."}
    result = call(server, "ask_to_change_approved", **ask)
    assert "The engineer allowed it" in result.content[0].text
    question = json.loads(asked[0].read_text(encoding="utf-8"))
    assert question["options"] == ["Allow", "Deny"]
    assert (
        "Stopper 1 to 25 mm" in question["question"]
        and "time 0.3 s → 0.2 s" in question["question"]
    )
    # Only the change allowed goes through, and the draft says the engineer allowed it.
    assert "not change" in error(server, "change_steps", changes=[faster[0] | {"time": 0.1}])
    assert not call(server, "change_steps", changes=faster).is_error
    assert _handed_in(tmp_path)["allowed"] == ["s2"]
    # A later edit of another step keeps it.
    call(server, "change_steps", changes=[{"step": "s1", "time": 2, "why": "Faster belt."}])
    assert _handed_in(tmp_path)["allowed"] == ["s2"]


def test_deny_keeps_the_step(conveyor: tuple[Path, dict[str, Any]], tmp_path: Path) -> None:
    server = _server(conveyor, tmp_path)
    _answer_later(tmp_path / "questions", "Deny")
    result = call(
        server, "ask_to_change_approved", step="s2", change={"remove": True}, why="Not needed."
    )
    assert result.content[0].text == "The engineer kept this step as it is. Skip it."
    assert "can't remove it" in error(server, "remove_step", step="s2")
    assert "isn't approved" in error(
        server, "ask_to_change_approved", step="s1", change={"time": 1}, why="Faster."
    )


def test_adds_and_removes_steps_by_name(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    back = {"id": "s3", "do": "move", "group": "stop1", "to": 0, "start": {"after": "s2"}}
    back |= {"time": 0.3, "why": "Lets the pallet go."}
    assert not call(server, "add_step", step=back).is_error
    assert [step["id"] for step in _handed_in(tmp_path)["cycle"]] == ["s1", "s2", "s3"]
    assert "already" in error(server, "add_step", step=back)
    assert not call(server, "remove_step", step="s3").is_error
    assert [step["id"] for step in _handed_in(tmp_path)["cycle"]] == ["s1", "s2"]
    assert 'There is no step "s9"' in error(server, "remove_step", step="s9")
    assert 'waits for "s1", which is no step' in error(server, "remove_step", step="s1")
