"""Changes to a machine that comes as a STEP file, each check with a fault put in on purpose."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pytest
from build123d import (
    Axis,
    Box,
    Color,
    Compound,
    Cylinder,
    GeomType,
    Location,
    Part,
    Pos,
    Rotation,
    chamfer,
    export_step,
    fillet,
)
from kinemate_maker import shapes
from kinemate_maker.bounds import bounds
from kinemate_maker.check import rows
from kinemate_maker.given import Given, changed, through_cycle
from kinemate_maker.given_look import measured
from kinemate_maker.given_step import write, write_alone
from kinemate_maker.rounds import NoRoundError, resized
from kinemate_maker.step import new_document, save, titled
from kinemate_maker.stretch import NoCleanCutError, clean, lengthened
from kinemate_maker.touch import Skin, touch
from OCP.BRepExtrema import BRepExtrema_DistShapeShape

Json = dict[str, Any]
SAME = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
TABLE, BOX = "Cell/Table", "Cell/Box"
SCREW = "Cell/{}/Screw"
GUIDE = "Cell/{}/Guide"


def named(shape: Any, name: str, grey: float = 0.5) -> Any:
    shape.label = name
    shape.color = Color(grey, grey, grey)
    return shape


def plate() -> Part:
    """100 x 40 x 10 with a hole of 8 at x = 20 and one at x = -20."""
    return Box(100, 40, 10) - Pos(20, 0, 0) * Cylinder(4, 20) - Pos(-20, 0, 0) * Cylinder(4, 20)


@pytest.fixture(scope="module")
def cell(tmp_path_factory: Any) -> Given:
    """A box of 100 between two guides of the same design, on a table, and a post the box passes 5 mm from."""

    def holder(name: str, at: Location) -> Compound:
        guide = named(Pos(0, 0, 30) * Box(10, 200, 40), "Guide", 0.4)
        screw = named(Pos(0, 0, 12) * Cylinder(3, 20), "Screw", 0.2)
        return named(Compound(children=[guide, screw]), name).locate(at)

    left = holder("Left", Location((-55, 0, 0)))
    right = holder("Right", Location((55, 0, 0)))
    table = named(Pos(0, 0, 0) * Box(300, 300, 20), "Table", 0.6)
    product = named(Pos(0, 0, 30) * Box(100, 60, 40), "Box", 0.9)
    post = named(Pos(65, 220, 30) * Box(20, 20, 40), "Post", 0.1)
    file = tmp_path_factory.mktemp("cell") / "cell.step"
    export_step(Compound(label="Cell", children=[table, left, right, product, post]), str(file))
    return Given(file, file.with_suffix(".xbf"))


def wider(by: float, **more: Any) -> Json:
    return {
        "parts": [BOX],
        "how": "stretch",
        "axis": "x",
        "at": 0,
        "by": by,
        "keep": "middle",
        **more,
    }


def side(name: str, x: float) -> Json:
    return {"parts": [GUIDE.format(name), SCREW.format(name)], "how": "move", "move": [x, 0, 0]}


STILL = [{"at": 0, "was": [SAME], "now": [SAME]}]


def tried(
    cell: Given, changes: list[Json], room: Path, movers: Json | None = None, poses: Any = STILL
) -> Json:
    now, fates = changed(cell.parts, changes)
    assert not [fate.fault for fate in fates.values() if fate.fault]
    return through_cycle(cell.parts, now, fates, movers or {}, poses, room / "pairs.json")


def test_a_cut_between_the_holes_only_adds_length() -> None:
    before = plate().solid().wrapped
    after = lengthened(before, 0, 0, 30)
    low, high = bounds(after)
    assert (high - low).round(3).tolist() == [130, 40, 10]
    assert shapes.volume(after) == pytest.approx(shapes.volume(before) + 30 * 40 * 10, abs=0.01)
    assert shapes.valid(after)


@pytest.mark.parametrize("by", [3, 30, -2])
def test_a_longer_part_has_no_seam(by: float) -> None:
    sleeve = Pos(0, 0, 2.5) * Cylinder(9, 5) + Pos(0, 0, 26.5) * Cylinder(5.5, 43)
    before = (sleeve - Pos(0, 0, 24) * Cylinder(3.3, 48)).solid().wrapped
    after = lengthened(before, 2, 2.5, by)
    assert len(Compound(after).faces()) == len(Compound(before).faces())
    assert clean(after, 2)[0] == pytest.approx((0, 5 + by))


def test_a_cut_through_a_hole_is_refused_and_says_where_it_goes() -> None:
    shape = plate().solid().wrapped
    with pytest.raises(NoCleanCutError, match=r"-16\.0 to 16\.0"):
        lengthened(shape, 0, 20, 10)
    assert clean(shape, 0) == [
        pytest.approx(one, abs=0.01) for one in ((-50, -24), (-16, 16), (24, 50))
    ]


def test_shorter_never_eats_a_hole() -> None:
    shape = plate().solid().wrapped
    assert shapes.volume(lengthened(shape, 0, 0, -30)) == pytest.approx(
        shapes.volume(shape) - 30 * 40 * 10, abs=0.01
    )
    with pytest.raises(NoCleanCutError):
        lengthened(shape, 0, 0, -40)


def nest(bore: float, out: float = 80) -> Any:
    """A ring with a blind bore, broken edges on both, and a hole through its floor."""
    ring = Cylinder(out / 2, 20) - Pos(0, 0, 4) * Cylinder(bore / 2, 12) - Cylinder(3, 40)
    rims = [e for e in ring.edges().filter_by(GeomType.CIRCLE) if pytest.approx(10) == e.center().Z]
    return chamfer(rims, 1).solid().wrapped


@pytest.mark.parametrize(
    ("before", "after"),
    [((60, 80), (70, 80)), ((60, 80), (50, 80)), ((60, 80), (60, 90)), ((60, 80), (60, 70))],
)
def test_a_round_wall_gets_another_size_and_keeps_its_broken_edge(
    before: tuple[float, float], after: tuple[float, float]
) -> None:
    (d, to) = next((a, b) for a, b in zip(before, after, strict=True) if a != b)
    made, wanted = resized(nest(*before), 2, d, to), nest(*after)
    assert shapes.valid(made)
    assert shapes.volume(made) == pytest.approx(shapes.volume(wanted), abs=0.01)
    assert len(Compound(made).faces()) == len(Compound(wanted).faces())


def test_nothing_is_left_of_an_old_wall_drawn_in_four_quarters() -> None:
    """Some programs draw a bore as a square with round corners, with a hair of a flat between them."""
    square = Pos(0, 0, 4) * Box(60.5, 60.5, 12)
    ring = Cylinder(40, 20) - fillet(square.edges().filter_by(Axis.Z), 30.249)
    made = resized(ring.solid().wrapped, 2, 60.5, 70.5)
    wanted = Cylinder(40, 20) - Pos(0, 0, 4) * Cylinder(35.25, 12)
    assert shapes.volume(made) == pytest.approx(wanted.volume, abs=0.01)
    assert len(Compound(made).faces()) == len(wanted.faces())


def test_a_wall_that_can_not_be_done_is_refused_and_says_why() -> None:
    with pytest.raises(NoRoundError, match="It has 6, 60, 80"):
        resized(nest(60), 2, 61, 70)
    with pytest.raises(NoRoundError):
        resized(nest(60), 2, 60, 82)
    with pytest.raises(NoRoundError, match="nothing would be left"):
        resized(nest(60), 2, 6, 0.01)
    pin = Cylinder(10, 40) - Rotation(90, 0, 0) * Cylinder(2, 60)
    with pytest.raises(NoRoundError, match="crosses"):
        resized(pin.solid().wrapped, 2, 20, 24)
    assert shapes.valid(resized(pin.solid().wrapped, 2, 20, 18))
    soft = Cylinder(10, 40)
    soft = fillet(soft.edges().filter_by(GeomType.CIRCLE).sort_by(Axis.Z)[-1:], 2)
    with pytest.raises(NoRoundError, match="rounded off"):
        resized(soft.solid().wrapped, 2, 20, 24)


def test_a_wider_round_product_runs_into_what_holds_it(tmp_path: Path) -> None:
    """The product gets wider and its nest does not: found. Both: fine, and one drawing for two nests."""
    shapes_of = {"Nest": Part(nest(60.5)), "Roll": Pos(0, 0, 8) * Cylinder(30, 20)}
    parts = [
        named(Location((x, 0, 0)) * shape, f"{name}{x}")
        for x in (0, 200)
        for name, shape in shapes_of.items()
    ]
    file = tmp_path / "nests.step"
    export_step(Compound(label="Cell", children=parts), str(file))
    given = Given(file, file.with_suffix(".xbf"))
    rolls, nests = [[f"Cell/{name}{x}" for x in (0, 200)] for name in ("Roll", "Nest")]
    wide = {"parts": rolls, "how": "round", "axis": "z", "d": 60, "to": 70}
    bored = {"parts": nests, "how": "round", "axis": "z", "d": 60.5, "to": 70.5}
    assert len(tried(given, [wide], tmp_path)["clashes"]) == 2
    assert tried(given, [wide, bored], tmp_path)["clashes"] == []
    now, fates = changed(given.parts, [wide, bored])
    assert {fate.what for fate in fates.values()} == {"changed"}
    assert now[nests[0]].body is now[nests[1]].body


def test_a_wider_box_runs_into_both_guides(cell: Given, tmp_path: Path) -> None:
    found = tried(cell, [wider(20)], tmp_path)
    ran = {one["parts"][0]: one["mm3"] for one in found["clashes"] if one["parts"][1] == BOX}
    screws = {SCREW.format("Left"), SCREW.format("Right")}
    assert ran.keys() == {GUIDE.format("Left"), GUIDE.format("Right")} | screws
    assert ran[GUIDE.format("Left")] == ran[GUIDE.format("Right")] == 10 * 60 * 40


def test_guides_that_go_along_end_the_clash_and_still_touch(cell: Given, tmp_path: Path) -> None:
    found = tried(cell, [wider(20), side("Left", -10), side("Right", 10)], tmp_path)
    assert found["clashes"] == [] and found["loose"] == []
    again = tried(cell, [wider(20), side("Left", -10), side("Right", 10)], tmp_path)
    assert again["measured"] == 0, "what was measured once is remembered"


def test_a_guide_too_far_out_no_longer_touches(cell: Given, tmp_path: Path) -> None:
    found = tried(cell, [wider(20), side("Left", -12), side("Right", 10)], tmp_path)
    assert [one["parts"] for one in found["loose"]] == [[GUIDE.format("Left"), BOX]]


def test_a_clash_in_the_middle_of_the_cycle_is_found(cell: Given, tmp_path: Path) -> None:
    def pushed(y: float) -> list[float]:
        return [1, 0, 0, 0, 0, 1, 0, y, 0, 0, 1, 0]

    poses = [
        {"at": t, "was": [pushed(y)], "now": [pushed(y)]} for t, y in ((0, 0), (1, 220), (2, 400))
    ]
    changes = [wider(20), side("Left", -10), side("Right", 10)]
    found = tried(cell, changes, tmp_path, {BOX: 0}, poses)
    assert [(one["parts"], one["at"], one["mm3"]) for one in found["clashes"]] == [
        ([BOX, "Cell/Post"], 1, 5 * 20 * 40)
    ]


def test_two_ways_to_one_shape_are_one_new_design(tmp_path: Path) -> None:
    doc, tool = new_document()
    bar = tool.AddShape(plate().solid().wrapped, False)
    pair = tool.NewShape()
    for y in (0, 100):
        titled(tool.AddComponent(pair, bar, Location((0, y, 0)).wrapped), f"Bar at {y}")
    tool.UpdateAssemblies()
    save(doc, tmp_path / "pair.step")
    parts = Given(tmp_path / "pair.step", tmp_path / "pair.xbf").parts
    one, other = parts

    def longer(path: str, at: float) -> Json:
        return {"parts": [path], "how": "stretch", "axis": "x", "at": at, "by": 20, "keep": "low"}

    now, _ = changed(parts, [longer(one, -5), longer(other, 5)])
    assert now[one].body is now[other].body
    now, _ = changed(parts, [longer(one, 0), longer(other, 40)])
    assert now[one].body is not now[other].body


def test_the_written_machine_has_the_change_and_all_else_as_it_was(
    cell: Given, tmp_path: Path
) -> None:
    changes = [
        wider(20),
        side("Left", -10),
        side("Right", 10),
        {**wider(40), "parts": [GUIDE.format("Right")], "axis": "y"},
    ]
    now, _ = changed(cell.parts, changes)
    places = {
        path: [v.round(3).tolist() for v in bounds(part.world())] for path, part in now.items()
    }
    alone = write_alone(cell, now, [GUIDE.format("Right")], tmp_path / "parts")
    assert alone == {GUIDE.format("Right"): "Guide.step"}
    write(cell, now, tmp_path / "new.step")
    again = Given(tmp_path / "new.step", tmp_path / "new.xbf")
    assert {
        path: [v.round(3).tolist() for v in bounds(part.world())]
        for path, part in again.parts.items()
    } == places
    guide = Given(tmp_path / "parts" / "Guide.step", tmp_path / "guide.xbf")
    (only,) = guide.parts.values()
    low, high = bounds(only.world())
    assert (high - low).round(3).tolist() == [10, 240, 40]


def test_holes_are_read_with_their_places(cell: Given, tmp_path: Path) -> None:
    file = tmp_path / "plate.step"
    export_step(named(plate(), "Plate"), str(file))
    (part,) = Given(file, tmp_path / "new.xbf").parts.values()
    found = measured(part)
    assert sorted(
        (hole["d"], hole["along"], hole["at"][0]) for hole in found["rounds"] if hole["inside"]
    ) == [
        (8, "z", -20),
        (8, "z", 20),
    ]
    assert np.allclose(found["clean"]["x"], [[-50, -24], [-16, 16], [24, 50]])


def test_the_quick_touch_says_the_same_as_the_exact_distance() -> None:
    """A frame with a window, a bar that stands in it, beside it and inside it, at many places and turns."""
    frame = (Box(100, 80, 12) - Box(60, 40, 12) - Pos(40, 30, 0) * Cylinder(4, 12)).solid().wrapped
    bar = (Cylinder(5, 30) + Pos(0, 0, 10) * Box(14, 4, 4)).solid().wrapped
    one, other = Skin(frame), Skin(bar)
    chance = np.random.default_rng(7)
    said = []
    for _ in range(150):
        spot = chance.uniform([-60, -50, -25], [60, 50, 25])
        turn = Location(tuple(spot), tuple(chance.choice([0, 90, 35], 3).astype(float)))
        where = turn.wrapped
        exact = BRepExtrema_DistShapeShape(frame, bar.Moved(where)).Value() <= 0.15
        said.append(exact)
        assert touch(one, other, rows(where), where, 0.15) == exact, spot
    assert 20 < sum(said) < 130


def test_a_part_all_inside_another_counts_as_touching() -> None:
    outer, inner = Skin(Box(50, 50, 50).solid().wrapped), Skin(Box(5, 5, 5).solid().wrapped)
    where = Location((3, 4, 5)).wrapped
    assert touch(outer, inner, rows(where), where, 0.15)
    assert touch(inner, outer, rows(where), where, 0.15)
