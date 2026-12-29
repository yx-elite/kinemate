"""The tool box looks at the test machines, asked through a real MCP client as Claude Code asks."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import anyio
import pytest
from kinemate_toolbox import machine, read_request
from kinemate_toolbox.cycle import SAID_AT_ONCE
from mcp import Client, StdioServerParameters
from mcp.server.mcpserver import MCPServer
from toolbox_runs import answer, call, conveyor_run, error, line_run, make_server_for

LOOK_TOOLS = {"overview", "list_children", "search_parts", "parts_in_region", "part_info"}


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict[str, Any]]:
    return conveyor_run(tmp_path_factory)


@pytest.fixture(scope="module")
def server(conveyor: tuple[Path, dict[str, Any]]) -> MCPServer:
    return make_server_for(conveyor[0])


@pytest.fixture(scope="module")
def truth(conveyor: tuple[Path, dict[str, Any]]) -> dict[str, Any]:
    return conveyor[1]


def _in(truth: dict[str, Any], path: str) -> str:
    """A truth file path is inside the top assembly."""
    return f"{truth['name']}/{path}"


def test_offers_its_tools_and_those_that_look_only_read(server: MCPServer) -> None:
    async def tools() -> Any:
        async with Client(server) as client:
            return (await client.list_tools()).tools

    found = {tool.name: tool for tool in anyio.run(tools)}
    speak = {"ask_engineer", "submit_proposal", "change_steps", "add_step", "remove_step"}
    speak |= {"change_group", "ask_to_change_approved", "propose_see_through"}
    speak |= {"change_shots", "add_shot", "remove_shot", "hide_in_tour"}
    shows = {"cycle", "play", "select_steps", "suggest_views", "tour_guide", "suggest_tour"}
    shows |= {"camera_line"}
    assert set(found) == LOOK_TOOLS | shows | speak
    assert all(found[name].annotations.read_only_hint for name in LOOK_TOOLS | shows)
    assert not any(found[name].annotations.read_only_hint for name in speak)


def test_offers_only_the_look_tools_and_one_answer_for_a_question(
    conveyor: tuple[Path, dict[str, Any]],
) -> None:
    server = make_server_for(conveyor[0], asks="question")

    async def tools() -> Any:
        async with Client(server) as client:
            return (await client.list_tools()).tools

    assert {tool.name for tool in anyio.run(tools)} == LOOK_TOOLS | {"answer_question"}


def test_overview_counts_every_part_of_the_truth_file(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    overview = answer(server, "overview")
    assert overview["name"] == truth["name"]
    assert overview["up"] == truth["up"]
    assert overview["counts"]["parts"] == truth["counts"]["leafInstances"]
    assert overview["counts"]["differentParts"] == truth["counts"]["uniqueParts"]
    names = {row["name"] for row in overview["top"]["rows"]}
    assert {"Frame (SUB)", "Belt Module (SUB)", "Pop-up Unit (SUB)"} <= names


def test_search_finds_a_stopper_unit_at_each_station(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    rows = answer(server, "search_parts", text="STOPPER unit")["rows"]
    # A raised stopper is a different design from a lowered one, so the units take two rows.
    units = [copy["path"] for row in rows for copy in row["paths"]]
    assert len(units) == len(truth["stations"])
    assert all(path.endswith(tuple(f"Stopper Unit (SUB):{n}" for n in (1, 2, 3))) for path in units)


def test_the_region_around_the_last_station_holds_the_pop_up(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    x = truth["stations"][-1]["palletX"]
    y = truth["layers"][0]["beltSurfaceY"]
    region = answer(
        server, "parts_in_region", low=[x - 150, y - 400, -300], high=[x + 150, y + 100, 300]
    )
    found = {copy["path"] for row in region["rows"] for copy in row["paths"]}
    assert {_in(truth, path) for path in truth["groups"]["popup"]} <= found


def test_each_copy_says_where_it_is(server: MCPServer, truth: dict[str, Any]) -> None:
    rows = answer(server, "search_parts", text="Pallet (SUB)")["rows"]
    places = {copy["path"]: copy["at"] for copy in rows[0]["paths"]}
    for pallet in truth["pallets"]:
        x, y, _ = places[_in(truth, pallet["path"])]
        assert x == pallet["x"]
        assert y > pallet["y"], "the centre of a pallet is above its belt"


def test_a_stopper_rod_is_long_and_round_with_its_body_on_its_centre_line(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    rod = next(path for path in truth["groups"]["stop1"] if "Stopper Rod" in path)
    info = answer(server, "part_info", path=_in(truth, rod))
    assert info["shape"]["long"] and info["shape"]["round"]
    assert info["centreLine"]["along"] == [0.0, 1.0, 0.0]
    neighbours = {part["name"] for part in info["sameLine"]}
    assert {"Stopper Body", "Stopper Roller"} <= neighbours
    assert info["copies"] == len(truth["stations"])


def test_a_side_rail_is_long_but_not_round(server: MCPServer, truth: dict[str, Any]) -> None:
    rail = _in(truth, "Frame (SUB):1/Side Rail 3000:1")
    shape = answer(server, "part_info", path=rail)["shape"]
    assert shape["long"] and not shape["round"]


def test_children_come_one_row_per_different_part(server: MCPServer, truth: dict[str, Any]) -> None:
    rows = answer(server, "list_children", path=_in(truth, "Pallet (SUB):1"))["rows"]
    assert [(row["name"], row["copies"]) for row in rows] == [
        ("Pallet Plate 320", 1),
        ("Locating Pin 16", 2),
    ]


def test_a_long_answer_stops_and_says_how_many_more(
    server: MCPServer, monkeypatch: pytest.MonkeyPatch
) -> None:
    whole = answer(server, "search_parts", text="e")["rows"]
    monkeypatch.setattr(machine, "SIZE", 1000)
    short = answer(server, "search_parts", text="e")
    assert 0 < len(short["rows"]) < len(whole)
    assert len(json.dumps(short["rows"], ensure_ascii=False)) <= 1000
    assert short["more"].startswith("and ") and short["more"].endswith("more, narrow your search")


def test_a_path_that_is_not_in_the_list_says_so_plainly(server: MCPServer) -> None:
    message = error(server, "part_info", path="Conveyor/Nothing:1")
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
def test_a_wrong_question_gets_a_plainanswer(
    server: MCPServer, tool: str, args: dict[str, Any], says: str
) -> None:
    assert says in error(server, tool, **args)


def test_a_request_that_does_not_fit_its_shape_is_refused(tmp_path: Path) -> None:
    (tmp_path / "request.json").write_text(json.dumps({"format": 1, "up": "y"}), encoding="utf-8")
    with pytest.raises(ValueError, match="doesn't fit its shape"):
        read_request(tmp_path)


def test_starts_as_claude_code_starts_it(conveyor: tuple[Path, dict[str, Any]]) -> None:
    command = StdioServerParameters(
        command=sys.executable, args=["-m", "kinemate_toolbox", str(conveyor[0])]
    )
    result = call(command, "overview")
    assert not result.is_error
    assert result.structured_content["counts"]["parts"] == conveyor[1]["counts"]["leafInstances"]


def test_on_the_line_a_hollow_square_column_is_not_round_but_a_sensor_is(
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    server = make_server_for(line_run(tmp_path_factory))
    column = answer(server, "part_info", path="Test Line TL-1/Loader LH:1/Column 80:1")["shape"]
    assert column["long"] and not column["round"]
    sensor = "Test Line TL-1/Loader LH:1/Proximity Sensor M12:1"
    assert answer(server, "part_info", path=sensor)["shape"]["round"]


def test_suggests_views_of_parts_from_a_side_and_refuses_what_it_cant_show(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    top = truth["name"]
    view = {"name": "Whole line", "parts": [top], "from": [1, -1, 1]}
    result = call(
        server, "suggest_views", views=[view, {**view, "name": "Above", "from": [0, 0, 1]}]
    )
    assert not result.is_error, result.content
    assert result.content[0].text.startswith("Suggested 2 views.")
    cut = call(server, "suggest_views", views=[{**view, "name": "Inside", "cut": True}])
    assert not cut.is_error, cut.content
    assert "no side" in error(server, "suggest_views", views=[{**view, "from": [0, 0, 0]}])
    assert "own name" in error(
        server, "suggest_views", views=[view, {**view, "name": "whole line"}]
    )
    assert "no path in the part list" in error(
        server, "suggest_views", views=[{**view, "parts": [f"{top}/Nowhere:1"]}]
    )
    # Names count as the page counts them: trimmed, and in UTF-16 units, so 21 emoji are 42.
    assert "no name" in error(server, "suggest_views", views=[{**view, "name": "   "}])
    assert "too long" in error(server, "suggest_views", views=[{**view, "name": "\U0001f527" * 21}])
    # The shape: a side of -1, 0 or 1, a cut that is true or false, and at most nine views.
    assert "Not suggested" in error(server, "suggest_views", views=[{**view, "cut": "yes"}])
    assert "Not suggested" in error(server, "suggest_views", views=[{**view, "from": [2, 0, 0]}])
    assert "Not suggested" in error(server, "suggest_views", views=[view] * 10)


def test_suggests_a_tour_of_shots_and_refuses_what_it_cant_show(
    server: MCPServer, truth: dict[str, Any]
) -> None:
    top = truth["name"]
    whole = {"title": "The line", "words": "Pallets go round.", "from": [1, -1, 1]}
    shot = {**whole, "title": "Pop-up", "parts": [top], "move": "crane", "seconds": 4}
    result = call(server, "suggest_tour", shots=[{**whole, "move": "orbit", "seconds": 6}, shot])
    assert not result.is_error, result.content
    assert result.content[0].text.startswith("Suggested a tour of 2 shots.")
    # The way into a shot: a glide, a cut or a fade, and nothing else.
    cut = call(server, "suggest_tour", shots=[shot, {**shot, "transition": "cut"}])
    assert not cut.is_error, cut.content
    assert "Not suggested" in error(
        server, "suggest_tour", shots=[shot, {**shot, "transition": "wipe"}]
    )
    assert "no path in the part list" in error(
        server, "suggest_tour", shots=[shot, {**shot, "parts": [f"{top}/Nowhere:1"]}]
    )
    # See through: what is in the way, or parts by their paths, and only paths it has.
    for glass in ("auto", [top]):
        seen = call(server, "suggest_tour", shots=[shot, {**shot, "seeThrough": glass}])
        assert not seen.is_error, seen.content
    assert "no path in the part list" in error(
        server, "suggest_tour", shots=[shot, {**shot, "seeThrough": [f"{top}/Nowhere:1"]}]
    )
    assert "Not suggested" in error(
        server, "suggest_tour", shots=[shot, {**shot, "seeThrough": []}]
    )
    # A shot that waits for a step needs the cycle, which this run has none of.
    assert "can't read the cycle" in error(
        server, "suggest_tour", shots=[shot, {**shot, "step": "nowhere"}]
    )
    assert "no title" in error(server, "suggest_tour", shots=[shot, {**shot, "title": "  "}])
    # The shape: two shots at least, a move it knows, and 3 to 30 seconds each.
    assert "Not suggested" in error(server, "suggest_tour", shots=[shot])
    assert "Not suggested" in error(server, "suggest_tour", shots=[shot, {**shot, "move": "zoom"}])
    assert "Not suggested" in error(server, "suggest_tour", shots=[shot, {**shot, "seconds": 2}])


def test_a_tour_the_chat_cant_show_is_refused_with_what_to_fix(server: MCPServer) -> None:
    machine = answer(server, "tour_guide")["machine"]
    shot = {"title": "The line", "from": [1, -1, 1], "move": "push", "seconds": 4}

    def refused(**fields: Any) -> list[str]:
        """What it says is wrong with a tour whose second shot has these fields."""
        said = error(server, "suggest_tour", shots=[shot, shot | fields])
        assert "Not suggested. Fix these" in said
        return [line for line in said.split("\n") if line.startswith("- ")]

    [problem] = refused(**{"from": [0, 0, 0]})
    assert "Shot 2 looks from no side" in problem
    [problem] = refused(words="  ")
    assert "Shot 2 has blank words" in problem
    # A camera just over the machine that looks at a point half a millimetre under it.
    over = [machine["middle"][0], machine["high"][1] + 10, machine["middle"][2]]
    near = {"position": over, "target": [over[0], over[1] - 0.5, over[2]]}
    back = {"position": over, "target": [over[0], over[1] - 1, over[2]]}
    [problem] = refused(camera={"start": back, "end": near})
    assert "At its end, the camera of shot 2 stands on the point it looks at" in problem
    fits = shot | {"words": "Pallets go round.", "camera": {"start": back, "end": back}}
    assert not call(server, "suggest_tour", shots=[shot, fits]).is_error


def test_the_tour_guide_gives_the_playbook_and_the_machines_numbers(
    conveyor: tuple[Path, dict[str, Any]], server: MCPServer, tmp_path: Path
) -> None:
    told = answer(server, "tour_guide")
    whole = answer(server, "overview")
    assert told["machine"]["size"] == [round(part) for part in whole["size"]]
    # Drawn with Y up and no front chosen, the front is +Z and the right +X.
    assert (told["machine"]["up"], told["machine"]["front"], told["machine"]["right"]) == (
        "+Y",
        "+Z",
        "+X",
    )
    wide, station = told["distances"]["wide"], told["distances"]["station"]
    assert station[1] < wide[0] < wide[1]
    assert any("product" in line for line in told["playbook"])
    assert "conveyor or line" in told["recipes"]
    assert told["cycle"].startswith("No cycle to film yet")
    # The example stands in front of the machine, above its middle.
    position, target = told["example"]["camera"]["position"], told["example"]["camera"]["target"]
    assert position[2] > target[2] and position[1] > target[1]
    # With the helper's facts, it gives them as they are.
    facts = tmp_path / "tour.txt"
    facts.write_text("The cycle lasts 4 s.", encoding="utf-8")
    known = make_server_for(conveyor[0], tour=str(facts), front="-x")
    told = answer(known, "tour_guide")
    assert told["cycle"] == "The cycle lasts 4 s."
    assert told["machine"]["front"] == "-X"


def test_the_tour_guide_gives_a_long_cycle_in_stretches(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    facts = tmp_path / "tour.txt"
    steps = [f"- {at} s to {at + 2} s, step s{at}: {'x' * 1000}" for at in range(150)]
    end = "- End of the cycle, 152 s: the box."
    facts.write_text("\n".join(["The cycle lasts 152 s.", *steps, end]), encoding="utf-8")
    server = make_server_for(conveyor[0], tour=str(facts))
    told = answer(server, "tour_guide")
    first = told["cycle"].split("\n")
    assert first[0] == "The cycle lasts 152 s."
    known = len(first) - 2
    assert first[-1].endswith(f"call tour_guide with `skip` {known} for the rest.")
    # From there on it gives the cycle alone, from the next step to the end.
    got = first[1:-1]
    while known < len(steps):
        more = answer(server, "tour_guide", skip=known)
        assert list(more) == ["cycle"] and len(more["cycle"]) <= SAID_AT_ONCE
        lines = more["cycle"].split("\n")
        got += lines if lines[-1] == end else lines[:-1]
        known = len(got) - (lines[-1] == end)
    assert got == [*steps, end]
    # Many steps at one moment still come one after another.
    steps = [f"- 1 s to 2 s, step s{at}: {'x' * 1000}" for at in range(100)]
    facts.write_text("\n".join(steps), encoding="utf-8")
    assert answer(server, "tour_guide", skip=60)["cycle"] == "\n".join(steps[60:])
    assert answer(server, "tour_guide", skip=100)["cycle"] == "The cycle has only 100 steps."


def test_refuses_a_camera_inside_a_part_or_looking_away(
    conveyor: tuple[Path, dict[str, Any]], server: MCPServer
) -> None:
    parts = json.loads(Path(read_request(conveyor[0])["parts"]).read_text(encoding="utf-8"))
    low, high = max(parts["parts"], key=lambda part: part["box"][1][0] - part["box"][0][0])["box"]
    inside = [(a + b) / 2 for a, b in zip(low, high, strict=True)]
    told = answer(server, "tour_guide")
    clear = told["example"]["camera"]
    whole = {"title": "The line", "from": [1, -1, 1], "move": "orbit", "seconds": 6}
    shot = {**whole, "title": "Close", "camera": {"start": clear, "end": clear}}
    result = call(server, "suggest_tour", shots=[whole, shot])
    assert not result.is_error, result.content
    inner = {"position": inside, "target": clear["target"]}
    assert "inside" in error(
        server, "suggest_tour", shots=[whole, {**shot, "camera": {"start": inner, "end": clear}}]
    )
    away = {"position": clear["position"], "target": [100_000, 0, 0]}
    assert "away from the machine" in error(
        server, "suggest_tour", shots=[whole, {**shot, "camera": {"start": clear, "end": away}}]
    )
    far = {"position": [1_000_000, 0, 0], "target": clear["target"]}
    assert "too far" in error(
        server, "suggest_tour", shots=[whole, {**shot, "camera": {"start": far, "end": clear}}]
    )
    # A camera that follows a group needs the cycle, which this run has none of.
    follows = {"start": clear, "end": clear, "follow": "pallet"}
    assert "can't read the cycle" in error(
        server, "suggest_tour", shots=[whole, {**shot, "camera": follows}]
    )
