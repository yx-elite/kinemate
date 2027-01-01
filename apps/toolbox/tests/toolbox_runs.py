"""Run folders for the test machines, and asking the tool box through a real MCP client."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import anyio
import pytest
from kinemate_toolbox import make_server, read_request
from mcp import Client, StdioServerParameters
from mcp.server.mcpserver import MCPServer

# The worker's test helpers make the part lists the way the helper does.
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "worker" / "tests"))
from worker_runs import make_conveyor, make_line, process, run_worker


def run_folder(step: Path, folder: Path) -> Path:
    """Processes a STEP file as the helper does, and writes the tool box's request.json."""
    job = folder / "job"
    code, messages, _ = process(step, job)
    assert code == 0, messages
    tree = job / "tree.json"
    scan = {"format": 1, "job": "scan", "step": str(step), "out": str(tree)}
    scan |= {"sha256": "0" * 64, "recipe": 1}
    code, messages = run_worker(folder / "scan", scan)
    assert code == 0, messages
    run = folder / "run"
    run.mkdir()
    request = {
        "format": 1,
        "tree": str(tree),
        "parts": str(job / "parts.json"),
        "up": "y",
        "questions": str(run / "questions"),
        "proposal": str(run / "proposal.json"),
        "beat": str(run / "beat"),
        "answerWithin": 1800,
    }
    (run / "request.json").write_text(json.dumps(request), encoding="utf-8")
    return run


def make_server_for(run: Path, **changes: Any) -> MCPServer:
    return make_server(read_request(run) | changes)


def conveyor_run(factory: pytest.TempPathFactory) -> tuple[Path, dict[str, Any]]:
    """The test conveyor's run folder, and its truth file."""
    folder = factory.mktemp("conveyor")
    step, truth = make_conveyor(folder)
    return run_folder(step, folder), truth


def line_run(factory: pytest.TempPathFactory) -> Path:
    """The test line's run folder."""
    folder = factory.mktemp("line")
    return run_folder(make_line(folder) / "test-line.step", folder)


def call(server: MCPServer | StdioServerParameters, tool: str, **args: Any) -> Any:
    async def ask() -> Any:
        async with Client(server) as client:
            return await client.call_tool(tool, args)

    return anyio.run(ask)


def answer(server: MCPServer | StdioServerParameters, tool: str, **args: Any) -> Any:
    """What a tool that looks things up answers."""
    result = call(server, tool, **args)
    assert not result.is_error, result.content
    return json.loads(result.content[0].text)


def error(server: MCPServer, tool: str, **args: Any) -> str:
    result = call(server, tool, **args)
    assert result.is_error
    return result.content[0].text
