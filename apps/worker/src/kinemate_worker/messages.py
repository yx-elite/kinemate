"""How the worker talks to the helper: one JSON message per line on standard output.

Nothing else may reach standard output. OpenCascade prints from C++ straight to it, so
`keep_output_for_messages` moves everything else to standard error, which the helper keeps in
worker.log, and keeps the real output for `say` alone.
"""

from __future__ import annotations

import json
import os
import sys
import time
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any, TextIO

_out: TextIO = sys.stdout


def keep_output_for_messages() -> None:
    global _out
    sys.stdout.flush()
    _out = os.fdopen(os.dup(1), "w", encoding="utf-8", newline="\n")
    os.dup2(2, 1)
    sys.stdout = sys.stderr


def say(message: dict[str, Any]) -> None:
    """Sends one message, such as {"type": "step", "step": "scan"}, and flushes it at once."""
    _out.write(json.dumps(message, separators=(",", ":")) + "\n")
    _out.flush()


class JobError(Exception):
    """A job failed for a reason the worker knows. `code` is one of WorkerErrorCode, and `part` the
    part it is about. The helper writes the sentence, in the person's language."""

    def __init__(self, code: str, part: str | None = None) -> None:
        super().__init__(code if part is None else f"{code}: {part}")
        self.code = code
        self.part = part


def write_json(out: Path, data: Any) -> None:
    """Writes a result file in one step: a reader sees all of it or none of it."""
    # A new name each time, so a file already at the temporary name is never written through.
    temp = out.with_name(f"{out.name}.{uuid.uuid4().hex}.tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    while_busy(lambda: os.replace(temp, out))


def while_busy[T](action: Callable[[], T]) -> T:
    """Does `action`, and tries again for half a second while the system says "not allowed": Windows
    holds a file for a moment that a virus scanner or the search reads. As `retryWhileBusy` does in
    packages/workspace."""
    for wait in (0.05, 0.1, 0.15, 0.2):
        try:
            return action()
        except PermissionError:
            time.sleep(wait)
    return action()
