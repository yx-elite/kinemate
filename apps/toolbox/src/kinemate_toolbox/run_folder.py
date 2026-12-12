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

import anyio
from kinemate_worker.messages import write_json
from kinemate_worker.shapes import shape_problem

NO_ANSWER = "No answer. Go with your best evidence and say how sure you are."
LOOK_EVERY = 0.25
"""Seconds between looks for an answer file or a heartbeat."""
STALE = 5.0
"""Seconds without a heartbeat after which the helper counts as gone."""

_numbers = itertools.count(1)


async def ask(folder: Path, question: str, options: list[str], within: float) -> str:
    """Writes q<N>.question.json and waits for q<N>.answer.json from the helper."""
    folder.mkdir(parents=True, exist_ok=True)
    name = f"q{next(_numbers)}"
    write_json(
        folder / f"{name}.question.json", {"format": 1, "question": question, "options": options}
    )
    answer_file = folder / f"{name}.answer.json"
    with anyio.move_on_after(within):
        while not answer_file.exists():
            await anyio.sleep(LOOK_EVERY)
        answer = json.loads(answer_file.read_text(encoding="utf-8"))
        problem = shape_problem("ToolboxAnswer", answer)
        if problem is not None:
            print(f"{answer_file.name} doesn't fit its shape: {problem}", file=sys.stderr)
        elif answer["answer"] is not None:
            return f"The engineer answered: {answer['answer']}"
    return NO_ANSWER


def watch_heartbeat(beat: Path) -> None:
    """Ends Claude Code and the tool box when the helper stops touching `beat`.

    Claude Code keeps running when the program that started it dies, so a closed or crashed app
    would leave it spending. The helper writes Claude Code's process number into the file every
    second; once it is `STALE` seconds old, or never came, the tool box ends Claude Code, then
    itself. The number is needed on Windows, where the tool box's parent is the `.venv` launcher
    that started it, not Claude Code."""
    started = time.time()

    def claude_code() -> int:
        with contextlib.suppress(OSError, ValueError):
            return int(beat.read_text(encoding="utf-8"))
        return os.getppid()

    def watch() -> None:
        while True:
            time.sleep(LOOK_EVERY)
            try:
                last = beat.stat().st_mtime
            except FileNotFoundError:
                last = started
            if time.time() - last > STALE:
                print("The helper's heartbeat stopped, so the run ends.", file=sys.stderr)
                with contextlib.suppress(OSError):
                    os.kill(claude_code(), signal.SIGTERM)
                os._exit(1)

    threading.Thread(target=watch, name="heartbeat", daemon=True).start()
