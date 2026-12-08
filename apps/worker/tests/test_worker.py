"""The worker answers the helper in JSON lines that fit the shared shapes."""

from __future__ import annotations

import json
import re
from pathlib import Path

from schemas import check_shape
from worker_runs import make_conveyor, run_worker

WORKER = Path(__file__).resolve().parents[1] / "src" / "kinemate_worker"


def test_hello_answers_with_done(tmp_path: Path) -> None:
    request = {"format": 1, "job": "hello"}
    check_shape("WorkerRequest", request)
    code, messages = run_worker(tmp_path / "job", request)
    assert code == 0
    assert [message["type"] for message in messages] == ["done"]
    for message in messages:
        check_shape("WorkerMessage", message)


def test_scan_writes_a_tree_file_that_fits_its_shape(tmp_path: Path) -> None:
    step, truth = make_conveyor(tmp_path)
    out = tmp_path / "job" / "tree.json"
    request = {
        "format": 1,
        "job": "scan",
        "step": str(step),
        "out": str(out),
        "sha256": "0" * 64,
        "recipe": 1,
    }
    check_shape("WorkerRequest", request)
    code, messages = run_worker(tmp_path / "job", request)
    assert code == 0
    assert [message["type"] for message in messages] == ["step", "done"]
    for message in messages:
        check_shape("WorkerMessage", message)
    tree = json.loads(out.read_text(encoding="utf-8"))
    check_shape("TreeFile", tree)
    parts = [node for node in tree["nodes"] if node["kind"] == "part"]
    assert len(parts) == truth["counts"]["leafInstances"]


def test_scan_of_a_file_that_is_not_step_says_why(tmp_path: Path) -> None:
    text = tmp_path / "notes.step"
    text.write_text("hello", encoding="utf-8")
    request = {"format": 1, "job": "scan", "step": str(text), "out": str(tmp_path / "t.json")}
    code, messages = run_worker(tmp_path / "job", {**request, "sha256": "0" * 64, "recipe": 1})
    assert code == 1
    assert messages[-1]["type"] == "error"
    assert messages[-1]["code"] == "NOT_STEP"
    check_shape("WorkerMessage", messages[-1])


def test_only_step_doc_opens_step_files_with_opencascade() -> None:
    openers = [
        path.name
        for path in WORKER.rglob("*.py")
        if re.search(r"\bSTEPCAFControl_Reader\b", path.read_text(encoding="utf-8"))
    ]
    assert openers == ["step_doc.py"]
