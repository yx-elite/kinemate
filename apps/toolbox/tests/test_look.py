"""The tool box looks at the test machines, asked through a real MCP client as Claude Code asks."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import anyio
import pytest
from kinemate_toolbox import machine, make_server, read_request
from mcp import Client, StdioServerParameters
from mcp.server.mcpserver import MCPServer

# The worker's test helpers make the part lists the way the helper does.
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "worker" / "tests"))
from worker_runs import make_conveyor, make_line, process, run_worker

LOOK_TOOLS = {"overview", "list_children", "search_parts", "parts_in_region", "part_info"}


def _run_folder(step: Path, folder: Path) -> Path:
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


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict[str, Any]]:
    folder = tmp_path_factory.mktemp("conveyor")
    step, truth = make_conveyor(folder)
    return _run_folder(step, folder), truth


@pytest.fixture(scope="module")
def server(conveyor: tuple[Path, dict[str, Any]]) -> MCPServer:
    return make_server(read_request(conveyor[0]))


@pytest.fixture(scope="module")
def truth(conveyor: tuple[Path, dict[str, Any]]) -> dict[str, Any]:
    return conveyor[1]


def _call(server: MCPServer | StdioServerParameters, tool: str, **args: Any) -> Any:
    async def ask() -> Any:
        async with Client(server) as client:
            return await client.call_tool(tool, args)

    return anyio.run(ask)


def _answer(server: MCPServer, tool: str, **args: Any) -> dict[str, Any]:
    result = _call(server, tool, **args)
    assert not result.is_error, result.content
    return result.structured_content


def _error(server: MCPServer, tool: str, **args: Any) -> str:
    result = _call(server, tool, **args)
    assert result.is_error
    return result.content[0].text


def _in(truth: dict[str, Any], path: str) -> str:
    """A truth file path is inside the top assembly."""
    return f"{truth['name']}/{path}"


def test_offers_the_five_look_tools_and_each_only_reads(server: MCPServer) -> None:
    async def tools() -> Any:
        async with Client(server) as client:
            return (await client.list_tools()).tools

    found = anyio.run(tools)
    assert {tool.name for tool in found} == LOOK_TOOLS
    assert all(tool.annotations.read_only_hint for tool in found)


def test_overview_counts_every_part_of_the_truth_file(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    overview = _answer(server, "overview")
    assert overview["name"] == truth["name"]
    assert overview["up"] == truth["up"]
    assert overview["counts"]["parts"] == truth["counts"]["leafInstances"]
    assert overview["counts"]["differentParts"] == truth["counts"]["uniqueParts"]
    names = {row["name"] for row in overview["top"]["rows"]}
    assert {"Frame (SUB)", "Belt Module (SUB)", "Pop-up Unit (SUB)"} <= names


def test_search_finds_a_stopper_unit_at_each_station(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    rows = _answer(server, "search_parts", text="STOPPER unit")["rows"]
    # A raised stopper is a different design from a lowered one, so the units take two rows.
    units = [path for row in rows for path in row["paths"]]
    assert len(units) == len(truth["stations"])
    assert all(path.endswith(tuple(f"Stopper Unit (SUB):{n}" for n in (1, 2, 3))) for path in units)


def test_the_region_around_the_last_station_holds_the_pop_up(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    x = truth["stations"][-1]["palletX"]
    y = truth["layers"][0]["beltSurfaceY"]
    region = _answer(
        server, "parts_in_region", low=[x - 150, y - 400, -300], high=[x + 150, y + 100, 300]
    )
    found = {path for row in region["rows"] for path in row["paths"]}
    assert {_in(truth, path) for path in truth["groups"]["popup"]} <= found


def test_a_stopper_rod_is_long_and_round_with_its_body_on_its_centre_line(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    rod = next(path for path in truth["groups"]["stop1"] if "Stopper Rod" in path)
    info = _answer(server, "part_info", path=_in(truth, rod))
    assert info["shape"]["long"] and info["shape"]["round"]
    assert info["centreLine"]["along"] == [0.0, 1.0, 0.0]
    neighbours = {part["name"] for part in info["sameLine"]}
    assert {"Stopper Body", "Stopper Roller"} <= neighbours
    assert info["copies"] == len(truth["stations"])


def test_a_side_rail_is_long_but_not_round(server: MCPServer, truth: dict[str, Any]) -> None:
    rail = _in(truth, "Frame (SUB):1/Side Rail 3000:1")
    shape = _answer(server, "part_info", path=rail)["shape"]
    assert shape["long"] and not shape["round"]


def test_children_come_one_row_per_different_part(server: MCPServer, truth: dict[str, Any]) -> None:
    rows = _answer(server, "list_children", path=_in(truth, "Pallet (SUB):1"))["rows"]
    assert [(row["name"], row["copies"]) for row in rows] == [
        ("Pallet Plate 320", 1),
        ("Locating Pin 16", 2),
    ]


def test_a_long_answer_stops_and_says_how_many_more(
    server: MCPServer, monkeypatch: pytest.MonkeyPatch
) -> None:
    whole = _answer(server, "search_parts", text="e")["rows"]
    monkeypatch.setattr(machine, "SIZE", 1000)
    answer = _answer(server, "search_parts", text="e")
    assert 0 < len(answer["rows"]) < len(whole)
    assert len(json.dumps(answer["rows"], ensure_ascii=False)) <= 1000
    assert answer["more"].startswith("and ") and answer["more"].endswith("more, narrow your search")


def test_a_path_that_is_not_in_the_list_says_so_plainly(server: MCPServer) -> None:
    message = _error(server, "part_info", path="Conveyor/Nothing:1")
    assert "'Conveyor/Nothing:1'" in message and "search_parts" in message


@pytest.mark.parametrize(
    ("tool", "args", "says"),
    [
        ("list_children", {"path": "Test Conveyor TC-3000/Cable Tray 100:1"}, "is a part"),
        ("search_parts", {"text": "  "}, "Give a word"),
        ("parts_in_region", {"low": [0, 0], "high": [1, 1, 1]}, "three numbers"),
        ("parts_in_region", {"low": [5, 0, 0], "high": [1, 1, 1]}, "at most"),
    ],
)
def test_a_wrong_question_gets_a_plain_answer(
    server: MCPServer, tool: str, args: dict[str, Any], says: str
) -> None:
    assert says in _error(server, tool, **args)


def test_a_request_that_does_not_fit_its_shape_is_refused(tmp_path: Path) -> None:
    (tmp_path / "request.json").write_text(json.dumps({"format": 1, "up": "y"}), encoding="utf-8")
    with pytest.raises(ValueError, match="doesn't fit its shape"):
        read_request(tmp_path)


def test_starts_as_claude_code_starts_it(conveyor: tuple[Path, dict[str, Any]]) -> None:
    command = StdioServerParameters(
        command=sys.executable, args=["-m", "kinemate_toolbox", str(conveyor[0])]
    )
    result = _call(command, "overview")
    assert not result.is_error
    assert result.structured_content["counts"]["parts"] == conveyor[1]["counts"]["leafInstances"]


def test_on_the_line_a_hollow_square_column_is_not_round_but_a_sensor_is(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    folder = tmp_path_factory.mktemp("line")
    server = make_server(read_request(_run_folder(make_line(folder) / "test-line.step", folder)))
    column = _answer(server, "part_info", path="Test Line TL-1/Loader LH:1/Column 80:1")["shape"]
    assert column["long"] and not column["round"]
    sensor = "Test Line TL-1/Loader LH:1/Proximity Sensor M12:1"
    assert _answer(server, "part_info", path=sensor)["shape"]["round"]
