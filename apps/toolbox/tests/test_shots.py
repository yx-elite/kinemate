"""Kinora reads the camera line of the showcase tour, changes single shots of it, and walks."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from kinemate_worker.messages import write_json
from kinemate_worker.shapes import shape_problem
from mcp.server.mcpserver import MCPServer
from test_steps import _takes_changes, _text
from toolbox_runs import answer, call, conveyor_run, error, make_server_for

POSE = {"position": [4000.0, 1500.004, 3000.0], "target": [0.0, 800.0, 0.0]}
WHOLE = {"id": "whole", "title": "The whole machine", "from": [1, 1, 1], "move": "orbit"}
STOP = {"id": "stop", "title": "Stopper", "from": [1, 0, 0], "move": "slide", "transition": "cut"}
LINE = {
    "format": 1,
    "made": True,
    "cycle": 24,
    "shots": [
        WHOLE | {"number": 1, "cycle": 1, "starts": 0, "ends": 6, "seconds": 6},
        STOP
        | {"number": 2, "cycle": 1, "starts": 6, "ends": 11, "seconds": 5}
        | {"shown": {"start": POSE, "end": POSE}},
    ],
    "gaps": [{"cycle": 1, "from": 11, "to": 24}],
}


@pytest.fixture(scope="module")
def conveyor(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict[str, Any]]:
    return conveyor_run(tmp_path_factory)


def _write_line(folder: Path, line: dict[str, Any]) -> None:
    assert shape_problem("CameraLine", line) is None
    write_json(folder / "camera.json", line)


def _server(
    conveyor: tuple[Path, dict[str, Any]], folder: Path, line: dict[str, Any] = LINE
) -> MCPServer:
    """A run on a module whose tour has the shots of `line`."""
    _write_line(folder, line)
    names = {"camera": "camera.json", "questions": "questions", "motion": "motion.json"}
    paths = {name: str(folder / file) for name, file in names.items()}
    return make_server_for(conveyor[0], proposals=str(folder / "proposals"), **paths)


def _walk(machine: dict[str, Any], *beside: float, **fields: Any) -> dict[str, Any]:
    """A walk along the conveyor, `beside` its middle, in mm, at each point."""
    (x, _, z), width = machine["middle"], machine["size"][2]
    ends = [x - 1000, x + 1000]
    points = [{"at": [end, 0, z + width / 2 + far]} for end, far in zip(ends, beside, strict=True)]
    return {"points": points, "eye": 1600} | fields


def test_reads_the_camera_line_with_short_numbers(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    line = answer(_server(conveyor, tmp_path), "camera_line")
    assert line["made"] is True
    assert [(shot["number"], shot["id"]) for shot in line["shots"]] == [(1, "whole"), (2, "stop")]
    assert line["shots"][1]["shown"]["start"]["position"] == [4000, 1500, 3000]
    assert line["gaps"] == LINE["gaps"]


def test_cuts_long_lists_of_parts_until_asked_for_one_shot(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    parts = [f"Machine/Part {n}" for n in range(12)]
    long = LINE | {"shots": [LINE["shots"][0], LINE["shots"][1] | {"parts": parts}]}
    server = _server(conveyor, tmp_path, long)
    assert answer(server, "camera_line")["shots"][1]["parts"] == [*parts[:3], "and 9 more"]
    assert answer(server, "camera_line", shot="stop")["parts"] == parts
    assert "whole, 2 is stop" in error(server, "camera_line", shot="gone")


def test_cuts_what_the_whole_tour_hides_until_asked_for_all_of_it(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    hidden = [f"Machine/Part {n}" for n in range(12)]
    server = _server(conveyor, tmp_path, LINE | {"hides": hidden})
    assert answer(server, "camera_line")["hides"] == [*hidden[:3], "and 9 more"]
    assert answer(server, "camera_line", hidden=True) == {"hides": hidden}
    assert answer(_server(conveyor, tmp_path), "camera_line", hidden=True) == {"hides": []}


def test_says_when_there_is_no_camera_line_yet(conveyor: tuple[Path, dict[str, Any]]) -> None:
    said = error(make_server_for(conveyor[0]), "camera_line")
    assert "no camera line yet" in said


def test_a_change_goes_to_the_engineer_with_only_the_shots_and_fields_it_sets(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    after = LINE | {
        "shots": [LINE["shots"][0], LINE["shots"][1] | {"seconds": 4, "ends": 10}],
        "gaps": [{"cycle": 1, "from": 10, "to": 24}],
    }
    # The helper writes the line again before it answers.
    taken = _takes_changes(tmp_path / "questions", then=lambda: _write_line(tmp_path, after))
    changes = [{"shot": "stop", "why": "Shorter.", "seconds": 4, "seeThrough": None}]
    said = _text(call(server, "change_shots", changes=changes))
    assert said.startswith("Done. It is on the engineer's camera row now.")
    # It says how the shots it changed are after it, and where the film still skips.
    facts = json.loads(said.split("\n\n")[1])
    assert [(shot["id"], shot["ends"]) for shot in facts["shots"]] == [("stop", 10)]
    assert facts["gaps"] == after["gaps"]
    edit = {"id": "stop", "shot": {"seconds": 4, "seeThrough": None}}
    assert taken == [{"format": 1, "why": "Shorter.", "shots": [edit]}]
    assert shape_problem("ToolboxChange", taken[0]) is None


def test_adds_a_shot_under_a_new_id_and_takes_one_away(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    taken = _takes_changes(tmp_path / "questions")
    shot = {"title": "Belt", "seconds": 5, "start": 12}
    _text(call(server, "add_shot", shot=shot, why="The belt was missing."))
    _text(call(server, "remove_shot", shot="whole", why="Not asked for."))
    (added,), (gone,) = (change["shots"] for change in taken)
    assert added["shot"] == shot
    assert added["id"] not in ("whole", "stop")
    assert gone == {"id": "whole", "shot": None}


def test_hides_parts_in_the_whole_tour_but_only_ones_the_machine_has(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    part = "Test Conveyor TC-3000/Cable Tray 100:1"
    after = LINE | {"hides": [part]}
    taken = _takes_changes(tmp_path / "questions", then=lambda: _write_line(tmp_path, after))
    said = _text(call(server, "hide_in_tour", why="It stands in front.", hide=[part]))
    # It says what the tour hides now.
    assert json.loads(said.split("\n\n")[1]) == {"hides": [part]}
    hiding = {"format": 1, "why": "It stands in front.", "hiding": {"hide": [part]}}
    assert taken == [hiding]
    assert shape_problem("ToolboxChange", hiding) is None
    gone = error(server, "hide_in_tour", why="Test.", show=[part, "Nowhere:1"])
    assert '"Nowhere:1" is no path' in gone
    assert "name the parts" in error(server, "hide_in_tour", why="Test.", hide=[])
    assert len(taken) == 1


def test_a_rejected_change_says_so(conveyor: tuple[Path, dict[str, Any]], tmp_path: Path) -> None:
    server = _server(conveyor, tmp_path)
    _takes_changes(tmp_path / "questions", "Reject")
    changes = [{"shot": "stop", "why": "Shorter.", "seconds": 4}]
    assert _text(call(server, "change_shots", changes=changes)) == (
        "The engineer rejected this change."
    )


def test_refuses_what_a_shot_cant_have(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    # Answers a change that gets through, so the test fails at once and never waits.
    _takes_changes(tmp_path / "questions")

    def refused(**fields: Any) -> str:
        return error(server, "change_shots", changes=[{"why": "Test.", "shot": "stop"} | fields])

    # It names the ids by number, as the engineer counts the shots.
    assert "1 is whole, 2 is stop" in refused(shot="3")
    assert "Nothing changed" in refused(seconds=0)
    assert "no title" in refused(title=" ")
    assert "Shot 2 looks from no side" in refused(**{"from": [0, 0, 0]})
    assert "Shot 2 has blank words" in refused(words=" ")
    # What the shape alone would only call unfit is said in words.
    assert '"transition" can\'t be cleared' in refused(transition=None, words=None)
    assert '"words"' not in refused(transition=None, words=None)
    walk = {"points": [{"at": [0, 0, 0]}, {"at": [1000, 0, 0]}]}
    assert 'The camera has no "eye"' in refused(camera=walk)
    assert 'The camera has no "end"' in refused(camera={"start": POSE})
    assert '"Nowhere:1" in shot 2 is no path' in refused(parts=["Nowhere:1"])
    assert "Nothing changed" in error(
        server, "add_shot", shot={"title": "Belt", "seconds": 5, "move": "zoom"}, why="Test."
    )
    assert "1 is whole" in error(server, "remove_shot", shot="3", why="Test.")
    assert not (tmp_path / "questions").exists()


def test_a_walk_keeps_to_clear_floor_unless_the_shot_looks_through(
    conveyor: tuple[Path, dict[str, Any]], tmp_path: Path
) -> None:
    server = _server(conveyor, tmp_path)
    machine = answer(server, "tour_guide")["machine"]
    taken = _takes_changes(tmp_path / "questions")

    def change(**fields: Any) -> Any:
        changes = [{"shot": "stop", "why": "Walk."} | fields]
        return call(server, "change_shots", changes=changes)

    # Beside the machine is clear. Its height is the floor's, whatever Kinora gives.
    beside = _walk(machine, 1500, 1500)
    assert not change(camera=beside).is_error
    # From one side to the middle it goes through the machine.
    through = _walk(machine, 1500, -machine["size"][2] / 2)
    said = change(camera=through)
    assert said.is_error
    assert "The walk in shot 2 goes through" in said.content[0].text
    assert "between points 1 and 2" in said.content[0].text
    assert not change(camera=through, seeThrough="auto").is_error
    # A shot that walks through things can't stop looking through them.
    walks = LINE["shots"][1] | {"camera": through, "seeThrough": "auto"}
    _write_line(tmp_path, LINE | {"shots": [LINE["shots"][0], walks]})
    assert "goes through" in change(seeThrough=None).content[0].text
    _write_line(tmp_path, LINE)
    far = _walk(machine, 1500, 100_000)
    assert "Point 2 of the walk in shot 2 is too far" in change(camera=far).content[0].text
    lost = beside | {"points": [beside["points"][0], beside["points"][1] | {"looks": "Nowhere"}]}
    said = change(camera=lost).content[0].text
    assert "Point 2 of the walk in shot 2 looks at" in said
    assert len(taken) == 2
