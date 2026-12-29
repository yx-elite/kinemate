"""How the tool box and the helper talk: files in the run folder, never a port, so it works the
same on macOS and Windows. See docs/ai-runs.md."""

from __future__ import annotations

import contextlib
import itertools
import json
import os
import signal
import sys
import threading
import time
from pathlib import Path
from typing import Any

import anyio
from kinemate_worker.messages import write_json
from kinemate_worker.shapes import shape_problem

NO_ANSWER = "No answer. Go with your best evidence and say how sure you are."
ALLOW, DENY = "Allow", "Deny"
"""The answers of a question that asks to allow one thing: ALLOW_OR_DENY in packages/schema."""
CHANGE_ACCEPTED, CHANGE_REJECTED = "Accept", "Reject"
"""The answers to a change once it is in the motion, and once the engineer rejected it."""
LOOK_EVERY = 0.25
"""Seconds between looks for an answer file or a heartbeat."""
STALE = 30.0
"""Seconds of looking without a new heartbeat after which the helper counts as gone. A big machine
on a busy computer has kept a helper that was fine from its heartbeat for over 7 seconds."""
GRACE = 30.0
"""Seconds the tool box waits longer than the helper does. The helper closes what nobody answered,
so an answer it took in the last moment is still read here."""

_numbers = itertools.count(1)


def marks_of(several: bool, recommended: list[str] | None) -> dict[str, Any]:
    """The marks of a question, left out of its file when not set."""
    marks: dict[str, Any] = {}
    if several:
        marks["several"] = True
    if recommended:
        marks["recommended"] = recommended
    return marks


async def ask(folder: Path, asked: dict[str, Any], within: float) -> str:
    """Asks the engineer one question and says what they answered, in words for Claude."""
    answer = await _answer(folder, asked, within)
    return NO_ANSWER if answer is None else f"The engineer answered: {answer}"


async def ask_set(folder: Path, questions: list[dict[str, Any]], within: float) -> str:
    """Asks the engineer several questions in one go and says what they answered to each, in words
    for Claude. They answer one after the other, may go back, and send all answers together, so
    every question is written at once and all answers are waited for."""
    names = [f"q{next(_numbers)}" for _ in questions]
    answers: list[str | None] = [None] * len(questions)

    async def one(place: int) -> None:
        together = {"id": names[0], "place": place, "of": len(questions)}
        asked = {"format": 1, **questions[place], "set": together}
        answer = await _hand(folder, names[place], "question", asked, within)
        answers[place] = None if answer is None else answer["answer"]

    async with anyio.create_task_group() as group:
        for place in range(len(questions)):
            group.start_soon(one, place)
    return "\n".join(
        f"{place + 1}. {asked['question']} "
        + ("No answer: go with your best evidence." if answer is None else f"Answer: {answer}")
        for place, (asked, answer) in enumerate(zip(questions, answers, strict=True))
    )


async def ask_for(folder: Path, approved: dict[str, Any], within: float) -> str | None:
    """Asks the engineer to allow one change to a step they approved. Gives ALLOW, DENY, their own
    words, or None for no answer."""
    return await _answer(folder, {"approved": approved, "options": [ALLOW, DENY]}, within)


async def _answer(folder: Path, asked: dict[str, Any], within: float) -> str | None:
    """Writes q<N>.question.json and waits for q<N>.answer.json from the helper."""
    question = {"format": 1, **asked}
    answer = await _hand(folder, f"q{next(_numbers)}", "question", question, within)
    return None if answer is None else answer["answer"]


async def hand_change(
    folder: Path, change: dict[str, Any], within: float
) -> tuple[str | None, str | None]:
    """Hands a change to the saved motion or the tour to the helper as c<N>.change.json (the
    ToolboxChange shape) and waits for its answer: CHANGE_ACCEPTED once it is in, CHANGE_REJECTED,
    words that say why it couldn't be made, or None when no answer came in time. With it, what
    holds what in the motion after the change, when it went in. The helper makes the change before
    it answers, so the next tool call already reads it in motion.json or camera.json."""
    answer = await _hand(folder, f"c{next(_numbers)}", "change", {"format": 1, **change}, within)
    if answer is None:
        return None, None
    return answer["answer"], answer.get("check")


async def hand_reply(folder: Path, reply: dict[str, Any], within: float) -> str | None:
    """Hands the answer to the run's one question to the helper as r<N>.reply.json (the ToolboxReply
    shape), and gives what the helper says: that it is taken, or what to put right."""
    answer = await _hand(folder, f"r{next(_numbers)}", "reply", {"format": 1, **reply}, within)
    return None if answer is None else answer["answer"]


async def _hand(
    folder: Path, name: str, kind: str, content: Any, within: float
) -> dict[str, Any] | None:
    """Writes <name>.<kind>.json and waits for <name>.answer.json from the helper, which writes one
    after `within` seconds at the latest: the answer file, or None when none came or it doesn't fit
    its shape."""
    folder.mkdir(parents=True, exist_ok=True)
    write_json(folder / f"{name}.{kind}.json", content)
    answer_file = folder / f"{name}.answer.json"
    with anyio.move_on_after(within + GRACE):
        while not answer_file.exists():
            await anyio.sleep(LOOK_EVERY)
        answer = json.loads(answer_file.read_text(encoding="utf-8"))
        problem = shape_problem("ToolboxAnswer", answer)
        if problem is not None:
            print(f"{answer_file.name} doesn't fit its shape: {problem}", file=sys.stderr)
        else:
            return answer
    return None


class Heartbeat:
    """The file the helper writes Claude Code's process number into every second, looked at every
    `LOOK_EVERY` seconds. The number is needed on Windows, where the tool box's parent is the
    `.venv` launcher that started it, not Claude Code."""

    def __init__(self, file: Path) -> None:
        self.file = file
        self.claude_code = os.getppid()
        self._written: int | None = None
        self._looks = 0

    def stopped(self) -> bool:
        """Looks once more, and says whether the helper is gone: it took the file away, or didn't
        write it for `STALE` seconds of looking. Those are counted, not read from the clock, so a
        computer that wakes up from sleep doesn't end the run."""
        try:
            written = self.file.stat().st_mtime_ns
        except FileNotFoundError:
            if self._written is not None:
                return True
            written = None
        except OSError:
            # Such as while another program on Windows holds it: no news, so it counts as a look.
            written = self._written
        if written == self._written:
            self._looks += 1
            return self._looks * LOOK_EVERY > STALE
        self._written, self._looks = written, 0
        # Half written: the number from before still holds.
        with contextlib.suppress(OSError, ValueError):
            self.claude_code = int(self.file.read_text(encoding="utf-8"))
        return False


def watch_heartbeat(file: Path) -> None:
    """Ends Claude Code and the tool box once the helper's heartbeat stopped.

    Claude Code keeps running when the program that started it dies, so a closed or crashed app
    would leave it spending."""
    beat = Heartbeat(file)

    def watch() -> None:
        while not beat.stopped():
            time.sleep(LOOK_EVERY)
        print("The helper's heartbeat stopped, so the run ends.", file=sys.stderr)
        with contextlib.suppress(OSError):
            os.kill(beat.claude_code, signal.SIGTERM)
        os._exit(1)

    threading.Thread(target=watch, name="heartbeat", daemon=True).start()
