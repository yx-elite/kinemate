"""The tool box asks the engineer and takes a proposal through the run folder, and ends the run
when the helper's heartbeat stops."""

from __future__ import annotations

import contextlib
import copy
import json
import os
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


def _answer_later(folder: Path, answer: str | None, kind: str = "question") -> list[Path]:
    """Answers the first question asked in `folder`, or the first file of another `kind`, as the
    helper does. Gives that file once it is answered."""
    asked: list[Path] = []

    def answer_it() -> None:
        while not (found := list(folder.glob(f"*.{kind}.json"))):
            time.sleep(0.05)
        reply = found[0].with_name(found[0].name.replace(f".{kind}.", ".answer."))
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


def test_a_question_carries_its_marks(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    asked = _answer_later(tmp_path, "Station 1; Station 3")
    server = make_server_for(conveyor[0], questions=str(tmp_path))
    stations = ["Station 1", "Station 2", "Station 3"]
    result = call(
        server,
        "ask_engineer",
        question="Which stations stop a pallet?",
        options=stations,
        several=True,
        recommended=["Station 1"],
    )
    assert result.content[0].text == "The engineer answered: Station 1; Station 3"
    question = json.loads(asked[0].read_text(encoding="utf-8"))
    assert question["several"] is True
    assert question["recommended"] == ["Station 1"]


def test_questions_asked_together_are_all_written_and_all_answered(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    answers = {"How fast?": "200 mm/s", "Which way?": None}

    def answer_all() -> None:
        while len(found := sorted(tmp_path.glob("*.question.json"))) < 2:
            time.sleep(0.05)
        for file in found:
            question = json.loads(file.read_text(encoding="utf-8"))
            assert question["set"]["of"] == 2
            assert question["set"]["id"] == found[0].name.split(".")[0]
            reply = file.with_name(file.name.replace(".question.", ".answer."))
            write_json(reply, {"format": 1, "answer": answers[question["question"]]})

    threading.Thread(target=answer_all, daemon=True).start()
    server = make_server_for(conveyor[0], questions=str(tmp_path))
    result = call(
        server,
        "ask_engineer",
        question="How fast?",
        options=["200 mm/s", "100 mm/s"],
        more=[{"question": "Which way?"}],
    )
    assert result.content[0].text == (
        "1. How fast? Answer: 200 mm/s\n2. Which way? No answer: go with your best evidence."
    )


@pytest.mark.parametrize(
    ("asked", "says"),
    [
        ({"several": True, "options": ["Only one"]}, "at least two options"),
        ({"options": ["A", "B"], "recommended": ["C"]}, "word for word"),
        ({"options": ["A", "B"], "recommended": ["A", "B"]}, "Recommend one option"),
        ({"more": [{"question": f"Q{n}?"} for n in range(4)]}, "4 questions at most"),
        ({"more": [{"question": "How far?", "options": [100, 80]}]}, "options in words"),
        (
            {"more": [{"question": "Which side?", "options": ["A", "B"], "recommended": "A"}]},
            "as a list",
        ),
    ],
)
def test_a_question_that_cannot_be_asked_is_refused(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path, asked: dict[str, Any], says: str
) -> None:
    server = make_server_for(conveyor[0], questions=str(tmp_path), answerWithin=0.5)
    assert says in error(server, "ask_engineer", question="Which?", **asked)
    assert not list(tmp_path.glob("*.question.json"))


def test_an_answer_given_in_the_last_moment_is_still_heard(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    _answer_later(tmp_path, "Left")
    server = make_server_for(conveyor[0], questions=str(tmp_path), answerWithin=0.001)
    result = call(server, "ask_engineer", question="Which way?")
    assert result.content[0].text == "The engineer answered: Left"


@pytest.mark.parametrize("engineer", ["says to guess", "is away"])
def test_no_answer_says_to_go_with_the_evidence(
    conveyor: tuple[Path, dict[str, Any]],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    engineer: str,
) -> None:
    monkeypatch.setattr(run_folder, "GRACE", 0)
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


class Unreadable(type(Path())):
    def stat(self, **_: Any) -> os.stat_result:
        raise PermissionError


def test_the_heartbeat_stops_after_many_looks_with_no_new_one_or_once_its_file_is_gone(
    tmp_path: Path,
) -> None:
    file = tmp_path / "beat"
    looks = int(run_folder.STALE / run_folder.LOOK_EVERY)

    never = run_folder.Heartbeat(file)
    assert [never.stopped() for _ in range(looks + 1)] == [False] * looks + [True]

    beat = run_folder.Heartbeat(file)
    # Written long ago by the clock, as after a sleep: the looks count.
    for written in (1_000, 2_000):
        file.write_text("4321", encoding="utf-8")
        os.utime(file, (written, written))
        assert not any(beat.stopped() for _ in range(looks + 1)), (
            "each new one starts the count again"
        )
    assert beat.claude_code == 4321
    assert beat.stopped()

    # A file that can't be looked at, such as while another program on Windows holds it, is no news.
    held = run_folder.Heartbeat(file)
    held.file = Unreadable()
    assert [held.stopped() for _ in range(looks + 1)] == [False] * looks + [True]

    gone = run_folder.Heartbeat(file)
    assert not gone.stopped()
    file.unlink()
    assert gone.stopped()
    assert gone.claude_code == 4321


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
    beating_until = time.monotonic() + 4
    while time.monotonic() < beating_until:
        beat.write_text(str(claude.pid), encoding="utf-8")
        time.sleep(0.5)
    assert toolbox.poll() is None, "a fresh heartbeat keeps the run going"
    # As the next start of the app does with a run that was left.
    beat.unlink()
    # Waits with its input open, as Claude Code keeps it: at the end of its input it would stop.
    try:
        toolbox.wait(timeout=10)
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


def test_hands_in_the_answer_to_a_question_of_the_compare_page(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = make_server_for(conveyor[0], asks="question", questions=str(tmp_path))
    why = "The new name says 100."
    assert "cannot_tell" in error(server, "answer_question", why=why)
    assert "180 characters" in error(server, "answer_question", answer="100", why=" ")
    assert "180 characters" in error(server, "answer_question", answer="100", why="x" * 181)
    assert not list(tmp_path.iterdir())

    asked = _answer_later(tmp_path, "Taken.", "reply")
    result = call(server, "answer_question", answer=" 100 ", why=why)
    assert result.content[0].text == "Taken."
    reply = {"format": 1, "answer": "100", "why": why}
    assert json.loads(asked[0].read_text(encoding="utf-8")) == reply


def test_says_why_it_cannot_tell_and_hands_in_again_when_nobody_takes_it(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = make_server_for(
        conveyor[0], asks="question", questions=str(tmp_path), answerWithin=0.3
    )
    args = {"cannot_tell": True, "answer": "100", "why": "No name says a stroke."}
    assert "Hand it in again" in error(server, "answer_question", **args)
    asked = _answer_later(tmp_path / "again", "Taken.", "reply")
    server = make_server_for(conveyor[0], asks="question", questions=str(tmp_path / "again"))
    assert not call(server, "answer_question", **args).is_error
    reply = {"format": 1, "why": "No name says a stroke."}
    assert json.loads(asked[0].read_text(encoding="utf-8")) == reply
