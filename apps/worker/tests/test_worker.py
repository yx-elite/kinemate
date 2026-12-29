"""The worker answers the helper in JSON lines that fit the shared shapes."""

from __future__ import annotations

import errno
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

import kinemate_worker.__main__ as worker
import pytest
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


def test_scan_starts_without_loading_opencascade(tmp_path: Path) -> None:
    """The engineer waits for the parts tree, and OpenCascade takes over half a second to load."""
    step, _ = make_conveyor(tmp_path)
    request = {
        "format": 1,
        "job": "scan",
        "step": str(step),
        "out": str(tmp_path / "tree.json"),
        "sha256": "0" * 64,
        "recipe": 1,
    }
    (tmp_path / "request.json").write_text(json.dumps(request), encoding="utf-8")
    code = (
        "import sys; from kinemate_worker.__main__ import main; ended = main(sys.argv[1:]); "
        "print(sorted({'OCP', 'numpy'} & set(sys.modules)), file=sys.stderr); sys.exit(ended)"
    )
    done = subprocess.run(
        [sys.executable, "-c", code, str(tmp_path)], capture_output=True, encoding="utf-8"
    )
    assert done.returncode == 0, done.stderr
    assert (tmp_path / "tree.json").exists()
    assert done.stderr.strip() == "[]"


def test_scan_of_a_file_that_is_not_step_says_why(tmp_path: Path) -> None:
    text = tmp_path / "notes.step"
    text.write_text("hello", encoding="utf-8")
    request = {"format": 1, "job": "scan", "step": str(text), "out": str(tmp_path / "t.json")}
    code, messages = run_worker(tmp_path / "job", {**request, "sha256": "0" * 64, "recipe": 1})
    assert code == 1
    assert messages[-1]["type"] == "error"
    assert messages[-1]["code"] == "NOT_STEP"
    check_shape("WorkerMessage", messages[-1])


def test_a_full_disk_ends_the_job_with_its_own_reason(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def full(_: dict[str, Any]) -> None:
        raise OSError(errno.ENOSPC, "No space left on device")

    said: list[dict[str, Any]] = []
    monkeypatch.setattr(worker, "keep_output_for_messages", lambda: None)
    monkeypatch.setattr(worker, "say", said.append)
    monkeypatch.setitem(worker.JOBS, "hello", full)
    (tmp_path / "request.json").write_text('{"format": 1, "job": "hello"}', encoding="utf-8")
    assert worker.main([str(tmp_path)]) == 1
    assert said == [{"type": "error", "code": "DISK_FULL"}]
    check_shape("WorkerMessage", said[0])


def test_a_request_that_does_not_fit_its_shape_runs_nothing(tmp_path: Path) -> None:
    step, _ = make_conveyor(tmp_path)
    out = tmp_path / "job" / "tree.json"
    request = {"format": 1, "job": "scan", "step": str(step), "out": str(out), "recipe": 1}
    code, messages = run_worker(tmp_path / "job", {**request, "sha256": "not a sha-256"})
    assert code != 0
    assert messages == []
    assert not out.exists()
    assert "WorkerRequest" in (tmp_path / "job" / "worker.log").read_text(encoding="utf-8")


def test_scan_never_writes_through_a_link_planted_beside_its_result(tmp_path: Path) -> None:
    step, _ = make_conveyor(tmp_path)
    job = tmp_path / "job"
    job.mkdir()
    victim = tmp_path / "important.docx"
    victim.write_text("the builder's own document", encoding="utf-8")
    try:
        (job / "tree.json.tmp").symlink_to(victim)
    except OSError:
        pytest.skip("this computer doesn't let tests make symbolic links")
    request = {"format": 1, "job": "scan", "step": str(step), "out": str(job / "tree.json")}
    code, _ = run_worker(job, {**request, "sha256": "0" * 64, "recipe": 1})
    assert code == 0
    assert victim.read_text(encoding="utf-8") == "the builder's own document"


def test_only_step_doc_opens_step_files_with_opencascade() -> None:
    openers = [
        path.name
        for path in WORKER.rglob("*.py")
        if re.search(r"\bSTEPCAFControl_Reader\b", path.read_text(encoding="utf-8"))
    ]
    assert openers == ["step_doc.py"]
