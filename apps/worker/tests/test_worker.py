"""The worker answers the helper in JSON lines that fit the shared shapes."""

from __future__ import annotations

import re
from pathlib import Path

from schemas import check_shape
from worker_runs import run_worker

WORKER = Path(__file__).resolve().parents[1] / "src" / "kinemate_worker"


def test_hello_answers_with_done(tmp_path: Path) -> None:
    request = {"format": 1, "job": "hello"}
    check_shape("WorkerRequest", request)
    code, messages = run_worker(tmp_path / "job", request)
    assert code == 0
    assert [message["type"] for message in messages] == ["done"]
    for message in messages:
        check_shape("WorkerMessage", message)


def test_only_step_doc_opens_step_files_with_opencascade() -> None:
    openers = [
        path.name
        for path in WORKER.rglob("*.py")
        if re.search(r"\bSTEPCAFControl_Reader\b", path.read_text(encoding="utf-8"))
    ]
    assert openers == ["step_doc.py"]
