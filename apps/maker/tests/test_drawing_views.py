"""Which views a part gets, where they stand, and what its shape is read as."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest
from kinemate_maker.drawing.choose import Choice, _keeps_outline, choose_views
from kinemate_maker.drawing.draw import _places
from kinemate_maker.drawing.features import Features, is_hole_floor, read_features
from kinemate_maker.drawing.sheet import Arc, Circle, Line
from kinemate_maker.drawing.solid import Solid, read_solid
from kinemate_maker.drawing.views import frame, look_at
from test_drawing_parts import built, tube_with_threads, window_plate


def chosen(name: str) -> tuple[Choice, Solid, Features, Any]:
    part, shape = built(name)
    solid = read_solid(shape)
    features = read_features(part, solid)
    return choose_views(shape, solid, features), solid, features, shape


@pytest.mark.parametrize(
    ("name", "views", "cut"),
    [
        ("base", {"front", "top"}, "front"),
        ("top", {"front", "top"}, "front"),
        ("bracket", {"front", "top", "left"}, None),
        ("housing", {"front", "left"}, "front"),
        ("shaft", {"front", "left"}, None),
        ("strip", {"front", "top"}, None),
        ("manifold", {"front", "top", "left"}, None),
        ("pocket", {"front", "left"}, "left"),
    ],
)
def test_only_the_views_that_are_needed(name: str, views: set[str], cut: str | None) -> None:
    choice = chosen(name)[0]
    assert set(choice.frames) == views
    assert (choice.cut[0] if choice.cut else None) == cut


def test_the_front_is_the_side_that_shows_the_shape() -> None:
    """The L of the bracket with its rib, not the plain back of its wall."""
    choice, solid, _, _ = chosen("bracket")
    assert abs(float(choice.frames["front"].n[1])) == pytest.approx(1)
    foot = next(f for f in solid.flats if f.out[2] > 0.99 and abs(f.middle[2] - 12) < 0.01)
    assert foot.edge_on == (1,)


def test_first_angle_puts_the_top_below_and_the_left_at_the_right() -> None:
    frames = chosen("bracket")[0].frames
    front = frames["front"]
    assert frames["top"].n == pytest.approx(front.v)
    assert frames["top"].u == pytest.approx(front.u)
    assert frames["left"].n == pytest.approx(-front.u)
    assert frames["left"].v == pytest.approx(front.v)
    board = SimpleNamespace(extent=lambda: (-10.0, -5.0, 10.0, 5.0))
    views = {place: SimpleNamespace(board=board) for place in ("front", "top", "left")}
    places = _places(SimpleNamespace(sketches=views), 9)  # type: ignore[arg-type]
    assert places["top"] == (0, -19)
    assert places["left"] == (29, 0)


def test_a_section_hides_nothing_and_has_its_cut_faces() -> None:
    choice, _, _, shape = chosen("housing")
    assert choice.cut
    place, level = choice.cut
    view = look_at(shape, choice.frames[place], level)
    assert len(view.loops) >= 2
    plain = look_at(shape, choice.frames[place])
    assert plain.hidden and not plain.loops


def test_a_cut_behind_a_boss_is_seen_as_one_that_loses_it() -> None:
    choice, solid, _, shape = chosen("flange")
    front = choice.frames["front"]
    assert _keeps_outline(shape, solid, front, 0)
    assert not _keeps_outline(shape, solid, front, -30)
    assert choice.cut is not None
    assert choice.cut[1] == pytest.approx(0)


def test_a_pocket_is_found_and_a_step_or_a_hole_is_not_one() -> None:
    _, solid, features, _ = chosen("pocket")
    assert [flat.corners[0][1] for flat in solid.flats if flat.sunk] == [pytest.approx(8)]
    _, solid, features, _ = chosen("bracket")
    assert not [f for f in solid.flats if f.sunk and not is_hole_floor(f, features.holes)]


def test_the_floor_of_a_counterbore_is_no_step() -> None:
    _, solid, features, _ = chosen("base")
    floors = [flat for flat in solid.flats if is_hole_floor(flat, features.holes)]
    assert len(floors) == 6
    assert all(float(flat.middle[2]) == pytest.approx(6.5) for flat in floors)


def test_a_round_edge_is_one_circle_and_no_seam_shows() -> None:
    """The bore of the flange runs through two blocks. Where they met must be no line."""
    choice, _, _, shape = chosen("flange")
    from_above = look_at(shape, choice.frames["top"])
    sizes = sorted(round(i.r, 3) for i in from_above.visible if isinstance(i, Circle))
    assert sizes == [3.3] * 4 + [5.5] * 4 + [15, 25]
    section = look_at(shape, choice.frames["front"], 0)
    level = [
        item
        for item in section.visible
        if isinstance(item, Line) and np.allclose((item.a[1], item.b[1]), 12)
    ]
    assert all(min(abs(item.a[0]), abs(item.b[0])) > 24.9 for item in level)


def test_a_chamfer_round_a_window_is_told_as_a_whole() -> None:
    """Its lines and the arcs between them go the same way: all thin, so all are drawn or none."""
    from_above = look_at(window_plate()[1], frame(np.eye(3)[0], np.eye(3)[1]))
    outline = [round(item.r, 2) for item in from_above.visible if isinstance(item, Arc)]
    assert outline == [10.0] * 8
    assert sum(isinstance(item, Line) for item in from_above.visible) == 8
    soft = [item for item, _ in from_above.soft]
    assert sorted(round(i.r, 2) for i in soft if isinstance(i, Arc)) == [9.0] * 4 + [11.0] * 4
    assert sum(isinstance(item, Line) for item in soft) == 8


def test_a_tube_behind_its_flange_keeps_its_hidden_circle() -> None:
    """A seam of the chamfer on its far end ends on that circle, and must not take it along."""
    from_above = look_at(tube_with_threads()[1], frame(np.eye(3)[0], np.eye(3)[1]))
    hidden = [round(item.r, 2) for item in from_above.hidden if isinstance(item, Circle)]
    assert hidden == [30.0]
