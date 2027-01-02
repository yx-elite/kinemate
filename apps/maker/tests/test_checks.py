"""Every check with a fault put in on purpose: one that never caught anything is not trusted."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import pytest
from build123d import Line, Polyline, extrude, make_face
from kinemate_maker import kit
from kinemate_maker.build import finished, from_kit
from kinemate_maker.check import check
from kinemate_maker.kit import shape
from kinemate_maker.library import block, rod
from kinemate_maker.measure import measure

Json = dict[str, Any]
SAME = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]


def at(x: float, y: float, z: float) -> list[float]:
    return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]


def port(name: str, spots: list, out: list, hole: Json | None = None) -> Json:
    along = [0, 1, 0] if out[0] else [1, 0, 0]
    return {"name": name, "at": spots[0], "out": out, "along": along, "spots": spots, "hole": hole}


def hole(d: float, depth: float | None = None, head: Json | None = None, thread: str | None = None):
    outer = float(thread[1:]) if thread else d
    return {"d": d, "thread": thread, "outer": outer, "depth": depth, "head": head}


def box(low: list, high: list) -> Json:
    return {"shape": "box", "from": low, "to": high}


def plate(**more: Any) -> Json:
    """60 x 40 x 10 with four holes, one blind thread, a pocket and round corners."""
    given = {
        "id": "plate",
        "material": "S235JR",
        "colour": "steel",
        "blocks": [box([0, 0, 0], [60, 40, 10])],
        "box": {"from": [0, 0, 0], "to": [60, 40, 10]},
        "ports": [
            port("under", [[30, 20, 0]], [0, 0, -1]),
            port(
                "holes", [[8, 8, 10], [52, 8, 10], [8, 32, 10], [52, 32, 10]], [0, 0, 1], hole(6.6)
            ),
            port("thread", [[0, 20, 5]], [-1, 0, 0], hole(4.2, 8, thread="M5")),
        ],
        "features": [
            {"kind": "corners", "axis": "z", "r": 5, "n": None},
            {
                "kind": "pocket",
                "name": "window",
                "from": [20, 10, 0],
                "to": [40, 30, 10],
                "opens": [0, 0, 1],
                "r": 4,
            },
        ],
    }
    return given | more


def faults(shape: Any, part: Json) -> str:
    return "\n".join(finished(shape, part)[1])


def rough() -> Any:
    """What a program of Kinora's would hand in: the plate without its holes."""
    from kinemate_maker import kit

    return kit.shape(plate())


def test_a_good_part_has_no_fault(tmp_path: Path) -> None:
    made = from_kit(plate(), tmp_path)
    assert made["ok"], made
    assert made["size"] == [60, 40, 10]


def test_a_port_over_a_window_is_still_on_its_face() -> None:
    """`under` stands in the middle of the window: the face is round it, not at it."""
    assert faults(rough(), plate()) == ""


def test_a_port_between_two_feet_is_on_their_face() -> None:
    bridge = plate(
        ports=[port("foot", [[30, 20, 0]], [0, 0, -1])],
        features=[
            {
                "kind": "pocket",
                "name": "gap",
                "from": [10, 0, 0],
                "to": [50, 40, 6],
                "opens": [0, 0, -1],
                "r": 0,
            }
        ],
    )
    shape = block(0, 60, 0, 40, 0, 10) - block(10, 50, 0, 40, 0, 6)
    assert faults(shape, bridge) == ""
    bridge["ports"] = [port("foot", [[30, 20, 2]], [0, 0, -1])]
    assert "no face here that looks along -Z" in faults(shape, bridge)


PLANTED = {
    "too small": (lambda: block(0, 58, 0, 40, 0, 10), "outer size along X"),
    "two pieces": (lambda: block(0, 20, 0, 40, 0, 10) + block(40, 60, 0, 40, 0, 10), "2 pieces"),
    "a hole nobody asked for": (
        lambda: rough() - rod(5, 10, (15, 20, 0)),
        "nobody asked",
    ),
    "no window": (lambda: block(0, 60, 0, 40, 0, 10), 'pocket "window"'),
    "no round corners": (
        lambda: block(0, 60, 0, 40, 0, 10) - block(20, 40, 10, 30, 0, 10),
        "corners r 5",
    ),
    "no wall at a hole": (lambda: rough() - block(44, 60, 0, 16, 0, 6), "of material is missing"),
    "a lump too much": (lambda: rough() + block(25, 40, 10, 20, 0, 10), 'pocket "window"'),
    "a dent": (
        lambda: rough() - block(20, 30, 32, 38, 6, 10),
        "round (25.0, 35.0, 8.0), 10.0 x 6.0 x 4.0 mm",
    ),
    "a face too high": (lambda: rough() + block(0, 14, 0, 14, 9, 12), "outer size along Z"),
}


@pytest.mark.parametrize("what", sorted(PLANTED))
def test_a_planted_fault_is_found(what: str) -> None:
    shape, words = PLANTED[what]
    assert words in faults(shape(), plate())


def test_a_hole_that_is_missing_or_too_shallow_is_found() -> None:
    from kinemate_maker.measure import measure

    part = plate()
    solid, _ = finished(rough(), part)
    asked = [one | {} for one in part["ports"]]
    asked[1] = port("holes", [*part["ports"][1]["spots"], [30, 5, 10]], [0, 0, 1], hole(6.6))
    assert 'port "holes": asked 5 holes d 6.6 right through, found 4' in "\n".join(
        measure(solid, part | {"ports": asked})
    )
    asked = [
        part["ports"][0],
        part["ports"][1],
        port("thread", [[0, 20, 5]], [-1, 0, 0], hole(4.2, 12, thread="M5")),
    ]
    assert "one is 8.00 deep and not 12.00" in "\n".join(measure(solid, part | {"ports": asked}))


def test_equal_holes_from_both_ends_keep_their_own_depth() -> None:
    bar = {
        "id": "bar",
        "material": "S235JR",
        "blocks": [box([0, 0, 0], [20, 20, 100])],
        "box": {"from": [0, 0, 0], "to": [20, 20, 100]},
        "features": [],
        "ports": [
            port("top", [[10, 10, 100]], [0, 0, 1], hole(5, 15, thread="M6")),
            port("foot", [[10, 10, 0]], [0, 0, -1], hole(5, 15, thread="M6")),
        ],
    }
    assert faults(block(0, 20, 0, 20, 0, 100), bar) == ""


def test_a_hole_that_opens_into_a_bore_is_as_deep_as_it_was_drilled() -> None:
    def fitting(depth: float) -> Json:
        return {
            "id": "fitting",
            "material": "EN AW-6082 T6",
            "blocks": [
                {
                    "shape": "round",
                    "at": [0, 0, 0],
                    "axis": [0, 0, 1],
                    "length": 40,
                    "d": 20,
                    "bore": 0,
                }
            ],
            "box": {"from": [-10, -10, 0], "to": [10, 10, 40]},
            "features": [
                {
                    "kind": "pocket",
                    "name": "bore",
                    "from": [-3, -3, 0],
                    "to": [3, 3, 25],
                    "opens": [0, 0, -1],
                    "r": 3,
                }
            ],
            "ports": [port("hose", [[10, 0, 20]], [1, 0, 0], hole(4.2, depth, thread="M5"))],
        }

    from kinemate_maker import kit
    from kinemate_maker.measure import measure

    assert faults(kit.shape(fitting(8)), fitting(8)) == ""
    shallow, _ = finished(kit.shape(fitting(5)), fitting(5))
    beside = fitting(5)
    beside["ports"][0]["spots"] = [[10, 8, 20]]
    assert "no wall round it" in faults(kit.shape(beside), beside)
    assert "one is 5.00 deep and not 8.00" in "\n".join(measure(shallow, fitting(8)))


# The machine: a base, a block that slides over it and a stop.


def cube(name: str, size: list, tmp: Path) -> tuple[Json, str]:
    part = {
        "id": name,
        "material": "S235JR",
        "blocks": [box([0, 0, 0], size)],
        "box": {"from": [0, 0, 0], "to": size},
        "ports": [],
        "features": [],
    }
    assert from_kit(part, tmp / name)["ok"]
    return part, str(tmp / name)


def machine(
    tmp: Path, places: dict[str, tuple], sizes: dict[str, list]
) -> tuple[list[Json], dict[str, str]]:
    parts, folders = [], {}
    for name, size in sizes.items():
        part, folders[name] = cube(name, size, tmp)
        part["copies"] = [
            {
                "id": name,
                "part": name,
                "place": at(*places[name]),
                "on": None if name == "base" else "base",
            }
        ]
        parts.append(part)
    return parts, folders


SIZES = {"base": [100, 20, 10], "slide": [20, 20, 10], "stop": [10, 20, 10]}
GOOD = {"base": (0, 0, 0), "slide": (0, 0, 10), "stop": (90, 0, 10)}


def poses(*ways: float) -> list[Json]:
    return [{"at": k, "moves": {"slide": at(way, 0, 0)}} for k, way in enumerate(ways)]


def test_a_good_machine_is_clean(tmp_path: Path) -> None:
    found = check(*machine(tmp_path, GOOD, SIZES), poses(0, 35, 70), tmp_path / "pairs.json")
    assert (found["clashes"], found["floating"]) == ([], [])


def test_a_clash_on_the_way_is_found_with_its_time_and_place(tmp_path: Path) -> None:
    found = check(*machine(tmp_path, GOOD, SIZES), poses(0, 35, 75), tmp_path / "pairs.json")
    [clash] = found["clashes"]
    assert clash["parts"] == ("slide", "stop")
    assert clash["mm3"] == pytest.approx(5 * 20 * 10)
    assert (clash["at"], clash["rest"]) == (2, False)
    assert clash["where"][:3] == [92.5, 10, 15]


def test_a_part_in_the_air_is_found(tmp_path: Path) -> None:
    found = check(
        *machine(tmp_path, GOOD | {"stop": (90, 0, 11)}, SIZES), poses(0), tmp_path / "pairs.json"
    )
    assert found["floating"] == ["stop"]


def test_a_known_pair_is_not_measured_again_and_a_changed_one_is(tmp_path: Path) -> None:
    parts, folders = machine(tmp_path, GOOD, SIZES)
    pairs = tmp_path / "pairs.json"
    first = check(parts, folders, poses(0, 75), pairs)
    again = check(parts, folders, poses(0, 75), pairs)
    assert first["measured"] > 0
    assert again["measured"] == 0
    assert again["clashes"] == first["clashes"]
    parts, folders = machine(tmp_path, GOOD | {"stop": (80, 0, 10)}, SIZES | {"stop": [20, 20, 10]})
    changed = check(parts, folders, poses(0, 75), pairs)
    assert changed["measured"] > 0
    assert changed["clashes"][0]["mm3"] == pytest.approx(15 * 20 * 10)


@pytest.mark.parametrize("damaged", ["", '{"a": {"mm3"', "[1]", "null"])
def test_a_damaged_list_of_known_pairs_counts_as_empty(tmp_path: Path, damaged: str) -> None:
    parts, folders = machine(tmp_path, GOOD, SIZES)
    pairs = tmp_path / "pairs.json"
    first = check(parts, folders, poses(0, 75), pairs)
    pairs.write_text(damaged, "utf-8")
    again = check(parts, folders, poses(0, 75), pairs)
    assert again["measured"] == first["measured"]
    assert check(parts, folders, poses(0, 75), pairs)["measured"] == 0


def test_a_part_that_is_taken_by_what_does_not_touch_it_is_found(tmp_path: Path) -> None:
    def hands(way: float, *one: str) -> list[Json]:
        moves = {"slide": at(way, 0, 0)}
        return [{"step": "take", "thing": "stop", "by": "slide", "one": [*one], "moves": moves}]

    def empty(name: str, hand: list[Json]) -> list[str]:
        found = check(*machine(tmp_path, GOOD, SIZES), poses(0), tmp_path / name, hand)
        return [one["step"] for one in found["empty"]]

    assert empty("a", hands(70, "slide")) == []
    assert empty("b", hands(69, "slide")) == ["take"]
    # It touches the base, but the base has no part in it.
    assert empty("c", hands(0, "slide")) == ["take"]
    assert empty("d", hands(0, "slide", "base")) == []


def test_a_wide_blind_hole_and_a_seat_end_flat_and_a_narrow_hole_in_a_cone() -> None:
    from kinemate_maker.shapes import hole_cutter

    def deepest(d: float, flat: bool = False) -> float:
        return -hole_cutter(hole(d, 10), 50, flat).bounding_box().min.Z

    assert deepest(10) == pytest.approx(13)
    assert deepest(25) == pytest.approx(10)
    assert deepest(12, flat=True) == pytest.approx(10)


SINK = {"d": 13.71, "depth": 3.555, "angle": 90}


def sunk(head: Json | None) -> Json:
    spots = [[10, 10, 8], [50, 30, 8]]
    return plate(
        blocks=[box([0, 0, 0], [60, 40, 8])],
        box={"from": [0, 0, 0], "to": [60, 40, 8]},
        ports=[port("flush", spots, [0, 0, 1], hole(6.6, head=head))],
        features=[],
    )


def made_of(one: Json) -> tuple[Any, list[str]]:
    return finished(shape(one), one)


def test_a_sink_for_a_countersunk_head_is_drilled_and_found() -> None:
    made, faults = made_of(sunk(SINK))
    assert faults == []
    # The cone between 13.71 and 6.6 mm, less the hole that goes through it, twice.
    straight, _ = made_of(sunk(None))
    r, low = 13.71 / 2, 3.3
    cone = math.pi * 3.555 * ((r * r + r * low + low * low) / 3 - low * low)
    assert straight.volume - made.volume == pytest.approx(2 * cone, rel=0.001)


@pytest.mark.parametrize(
    "planted", [None, {"d": 13.71, "depth": 3.555}, {"d": 11, "depth": 2.2, "angle": 90}]
)
def test_a_sink_that_is_missing_or_another_is_found(planted: Json | None) -> None:
    made, _ = made_of(sunk(planted))
    assert any(
        "asked 2 sinks of 90 degrees d 13.71, found 0" in one for one in measure(made, sunk(SINK))
    )


def test_a_rib_is_cut_to_the_very_line_between_its_ends() -> None:
    """Drawn by hand as an exact triangle it is the same rib: once the kit's own was 0.14 mm short, and the check blamed the right one."""
    wall = [box([0, 0, 0], [60, 90, 10]), box([0, 80, 10], [60, 90, 100])]
    legs = [[0, -70, 0], [0, 0, 80]]
    rib = {"kind": "wedge", "name": "rib", "corner": [30, 80, 10], "legs": legs, "thick": 10}
    part = plate(
        blocks=wall, box={"from": [0, 0, 0], "to": [60, 90, 100]}, ports=[], features=[rib]
    )
    bare = block(0, 60, 0, 90, 0, 10) + block(0, 60, 80, 90, 10, 100)
    line = Polyline((25, 80.1, 9.9), (25, 10, 9.9), (25, 10, 10), (25, 80, 90), (25, 80.1, 90))
    drawn = bare + extrude(make_face([line, Line(line @ 1, line @ 0)]), 10, dir=(1, 0, 0))
    assert shape(part).volume == pytest.approx(bare.volume + 70 * 80 / 2 * 10, abs=0.1)
    assert measure(drawn.solids()[0], part) == []


def edges(**more: Any) -> Json:
    return {
        "kind": "edges",
        "style": "chamfer",
        "width": 1,
        "sharp": [],
        "grooves": [],
    } | more


def on_top(tmp_path: Path, **more: Any) -> Json:
    """Two plates of one width, the upper one on the lower one, with the edges of both as asked."""
    low = {"ports": [], "material": None, "colour": "steel"}
    low |= {
        "blocks": [box([0, 0, 0], [80, 50, 15])],
        "box": {"from": [0, 0, 0], "to": [80, 50, 15]},
    }
    folders = {}
    parts = []
    for name, z in (("low", 0), ("up", 15)):
        turned = [
            [[x, y, 15 if name == "low" else 0] for x, y, _ in line]
            for line in more.get("sharp", [])
        ]
        feature = edges(**(more | {"sharp": turned}))
        made = low | {"id": name, "features": [feature]}
        made["copies"] = [{"id": f"{name}#1", "part": name, "place": at(0, 0, z), "on": None}]
        folders[name] = str(tmp_path / name)
        built = from_kit(made, tmp_path / name)
        assert built["ok"], built
        parts.append(made)
    seam = {"a": "up#1", "b": "low#1", "at": [[0, 0, 15], [80, 0, 15]], "out": [0, -1, 0]}
    return check(
        parts,
        folders,
        [{"at": 0, "moves": {}}],
        tmp_path / "pairs.json",
        seams=[seam | {"over": [0, 0, 1]}],
    )


def test_a_joint_with_sharp_edges_has_no_groove(tmp_path: Path) -> None:
    assert on_top(tmp_path, sharp=[[[0, 0, 0], [80, 0, 0]]])["grooves"] == []


@pytest.mark.parametrize("style", ["chamfer", "round"])
def test_broken_edges_in_a_joint_are_found(tmp_path: Path, style: str) -> None:
    found = on_top(tmp_path, style=style)["grooves"]
    assert [one["open"] for one in found] == ["up#1", "low#1"]
    assert all(0.5 <= one["wide"] <= 1 for one in found)


def test_every_free_edge_is_broken_and_a_joint_stays_sharp() -> None:
    line = [[0, 0, 15], [80, 0, 15]]
    part = {"blocks": [box([0, 0, 0], [80, 50, 15])], "features": [edges(sharp=[line])]}
    made = shape(part)
    # Eleven of its twelve edges are slopes, and three of them meet in a small face at six of its eight corners.
    assert len(made.faces()) == 6 + 11 + 6
    ends = made.edges().filter_by(lambda e: abs(e.length - 78) < 0.01 or abs(e.length - 80) < 2.01)
    assert any(e.position_at(0.5).Y < 1e-6 and abs(e.position_at(0.5).Z - 15) < 1e-6 for e in ends)


POCKET = {
    "kind": "pocket",
    "name": "seat",
    "from": [20, 10, 5],
    "to": [60, 40, 16],
    "opens": [0, 0, 1],
    "r": 4,
}


def test_an_inner_edge_is_left_as_the_cutter_makes_it() -> None:
    part = {"blocks": [box([0, 0, 0], [80, 50, 15])], "features": [POCKET, edges(sharp=[])]}
    assert (shape(part) & kit.pocket(POCKET)).volume < 1e-6


def test_a_square_part_goes_into_a_relieved_pocket() -> None:
    part = {"blocks": [box([0, 0, 0], [80, 50, 15])], "features": [POCKET]}
    square = block(20, 60, 10, 40, 5, 15)
    assert (shape(part) & square).volume > 20
    part["features"] = [
        POCKET | {"relief": [[x, y, 5] for x in (22.828, 57.172) for y in (12.828, 37.172)]}
    ]
    left = shape(part) & square
    assert left is None or left.volume < 0.01
