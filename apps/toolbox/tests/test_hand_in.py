"""The tool box asks the engineer and takes a proposal through the run folder, and ends the run
when the helper's heartbeat stops."""

from __future__ import annotations

import contextlib
import copy
import json
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

import pytest
from kinemate_toolbox import run_folder
from kinemate_toolbox.proposal import proposal_problems
from kinemate_worker.messages import write_json
from toolbox_runs import call, conveyor_run, error, make_server_for

SHARED = Path(__file__).resolve().parents[3] / "packages" / "schema" / "test"


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict[str, Any]]:
    return conveyor_run(tmp_path_factory)


def _answer_later(folder: Path, answer: str | None) -> list[Path]:
    """Answers the first question asked in `folder`, as the helper does. Gives the question file
    once it is answered."""
    asked: list[Path] = []

    def answer_it() -> None:
        while not (found := list(folder.glob("*.question.json"))):
            time.sleep(0.05)
        reply = found[0].with_name(found[0].name.replace(".question.", ".answer."))
        write_json(reply, {"format": 1, "answer": answer})
        asked.append(found[0])

    threading.Thread(target=answer_it, daemon=True).start()
    return asked


def _proposal(truth: dict[str, Any]) -> dict[str, Any]:
    """A right proposal for the test conveyor's first stopper, from its truth file."""
    root = truth["name"]
    stroke = next(m["stroke"] for m in truth["motions"] if m["group"] == "stop1")
    sure = {"evidence": "From the truth file", "sure": "high"}
    return {
        "belts": [
            {
                "id": "top",
                "name": "Upper belt",
                "parts": [f"{root}/Belt Module (SUB):1/Timing Belt 60:1"],
                "direction": [-1, 0, 0],
                "surface": truth["layers"][0]["beltSurfaceY"],
                **sure,
            }
        ],
        "groups": [
            {
                "id": "stop1",
                "name": "Stopper 1",
                "kind": "slide",
                "parts": [f"{root}/{path}" for path in truth["groups"]["stop1"]],
                "axis": [0, 1, 0],
                "travel": stroke,
                "modelledAt": 0,
                **sure,
            }
        ],
        "stations": [{"name": "Station 1", "at": [truth["stations"][0]["palletX"], 900, 0]}],
        "cycle": [
            {
                "id": "s1",
                "do": "run",
                "belt": "top",
                "start": {"first": True},
                "time": 3,
                "why": "In",
            },
            {"id": "s2", "do": "move", "group": "stop1", "to": stroke, "start": {"after": "s1"}}
            | {"time": 0.3, "why": "Stops the next pallet"},
        ],
    }


def test_a_question_waits_for_the_engineer_then_gives_the_answer(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    asked = _answer_later(tmp_path, "100 mm")
    server = make_server_for(conveyor[0], questions=str(tmp_path))
    result = call(server, "ask_engineer", question="How far?", options=["100 mm", "80 mm"])
    assert result.content[0].text == "The engineer answered: 100 mm"
    question = json.loads(asked[0].read_text(encoding="utf-8"))
    assert question == {"format": 1, "question": "How far?", "options": ["100 mm", "80 mm"]}


@pytest.mark.parametrize("engineer", ["says to guess", "is away"])
def test_no_answer_says_to_go_with_the_evidence(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path, engineer: str
) -> None:
    if engineer == "says to guess":
        _answer_later(tmp_path, None)
    server = make_server_for(conveyor[0], questions=str(tmp_path), answerWithin=0.5)
    result = call(server, "ask_engineer", question="Which way?")
    assert result.content[0].text == run_folder.NO_ANSWER


def test_a_right_proposal_lands_in_the_run_folder(conveyor: tuple[Path, dict[str, Any]]) -> None:
    run, truth = conveyor
    proposal = _proposal(truth)
    result = call(make_server_for(run), "submit_proposal", proposal=proposal)
    assert not result.is_error, result.content
    assert json.loads((run / "proposal.json").read_text(encoding="utf-8")) == proposal


def test_a_proposal_with_a_path_that_is_not_in_the_part_list_is_refused_by_name(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    run, truth = conveyor
    proposal = _proposal(truth)
    proposal["groups"][0]["parts"].append("Conveyor/Stopper Rod:9")
    proposal["groups"][0]["axis"] = [0, 0, 0]
    proposal["cycle"][1]["to"] = 99
    server = make_server_for(run, proposal=str(tmp_path / "proposal.json"))
    message = error(server, "submit_proposal", proposal=proposal)
    assert "Not handed in. Fix these, then hand it in again:" in message
    assert '"stop1" has a direction of zero.' in message
    assert "past its travel" in message
    assert '"Conveyor/Stopper Rod:9", which is no path in the part list' in message
    assert not (tmp_path / "proposal.json").exists()


def test_a_proposal_of_the_wrong_shape_says_where(conveyor: tuple[Path, dict[str, Any]]) -> None:
    proposal = _proposal(conveyor[1])
    proposal["cycle"][1]["start"] = {"after": "s1", "with": "s1"}
    message = error(make_server_for(conveyor[0]), "submit_proposal", proposal=proposal)
    assert "doesn't fit the shape" in message and "'cycle', 1, 'start'" in message


def test_a_slide_lifts_or_pushes_what_it_carries_and_nothing_else(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    run, truth = conveyor
    proposal = _proposal(truth)
    server = make_server_for(run, proposal=str(tmp_path / "proposal.json"))
    proposal["groups"][0]["carries"] = {"from": 10, "way": "pushes"}
    assert not call(server, "submit_proposal", proposal=proposal).is_error
    handed_in = json.loads((tmp_path / "proposal.json").read_text(encoding="utf-8"))
    assert handed_in["groups"][0]["carries"] == {"from": 10, "way": "pushes"}
    proposal["groups"][0]["carries"] = {"from": 10, "way": "throws"}
    message = error(server, "submit_proposal", proposal=proposal)
    assert "doesn't fit the shape" in message and "'groups', 0, 'carries', 'way'" in message


def test_finds_the_same_problems_as_the_helper() -> None:
    shared = json.loads((SHARED / "proposal-problems.json").read_text(encoding="utf-8"))
    assert proposal_problems(shared["proposal"]) == []
    for change in shared["changes"]:
        proposal = copy.deepcopy(shared["proposal"])
        *inside, last = change["set"]
        at = proposal
        for key in inside:
            at = at[key]
        at[last] = change["to"]
        assert proposal_problems(proposal) == change["problems"]


def test_a_table_that_spins_turns_past_its_travel_and_a_belt_with_a_speed_drives_a_pulley() -> None:
    shared = json.loads((SHARED / "proposal-problems.json").read_text(encoding="utf-8"))
    spinning = copy.deepcopy(shared["proposal"])
    spinning["groups"][1] |= {"spins": True, "startsAt": 450}
    spinning["cycle"][2]["to"] = 450
    assert proposal_problems(spinning) == []
    driven = copy.deepcopy(shared["proposal"])
    driven["belts"][0]["speed"] = 200
    driven["groups"][1]["drivenBy"] = {"belt": "top", "diameter": 50}
    del driven["cycle"][2]
    assert proposal_problems(driven) == []


def test_ends_claude_code_and_itself_once_the_heartbeat_stops(
    conveyor: tuple[Path, dict[str, Any]],
) -> None:
    run = conveyor[0]
    beat = run / "beat"
    # Stands in for Claude Code: it would wait a minute.
    claude = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    beat.write_text(str(claude.pid), encoding="utf-8")
    toolbox = subprocess.Popen(
        [sys.executable, "-m", "kinemate_toolbox", str(run)],
        stdin=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    beating_until = time.monotonic() + run_folder.STALE + 2
    while time.monotonic() < beating_until:
        beat.write_text(str(claude.pid), encoding="utf-8")
        time.sleep(0.5)
    assert toolbox.poll() is None, "a fresh heartbeat keeps the run going"
    # Waits with its input open, as Claude Code keeps it: at the end of its input it would stop.
    try:
        toolbox.wait(timeout=run_folder.STALE + 5)
    except subprocess.TimeoutExpired:
        toolbox.kill()
        pytest.fail(f"The tool box kept running; it said: {toolbox.communicate()[1]!r}")
    finally:
        with contextlib.suppress(subprocess.TimeoutExpired):
            claude.wait(timeout=5)
        claude.kill()
    said = toolbox.communicate()[1]
    assert "heartbeat stopped" in said
    assert toolbox.returncode != 0
    assert claude.returncode not in (None, 0), "Claude Code was ended"
