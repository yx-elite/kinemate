"""The holes of locating pins and the pins themselves, on real solids, and how a drawing says a slot."""

import math

import pytest
from kinemate_maker.drawing.callouts import hole_rows
from kinemate_maker.drawing.features import planned_holes
from kinemate_maker.drawing.words import Sign
from kinemate_maker.shapes import hole_cutter
from kinemate_maker.stock import draw
from test_drawing_parts import UP, fit, hole, port

LOCATING = {"d": 8, "long": 10, "cone": 6, "shank": 6, "shankLong": 9, "land": 1.6}


@pytest.mark.parametrize(("depth", "deep"), [(None, 20), (12, 12)], ids=["through", "blind"])
def test_a_slot_is_cut_to_its_width_and_length(depth: float | None, deep: float) -> None:
    cut = hole_cutter({"d": 8, "depth": depth, "head": None, "long": 2}, 20)
    size = cut.bounding_box().size
    assert pytest.approx((10, 8), abs=1e-3) == (size.X, size.Y)
    # Its floor is flat: 1 mm more stands over the face, and no drill's cone under it.
    over = size.Z - deep
    assert cut.volume == pytest.approx((math.pi * 16 + 2 * 8) * (deep + over), rel=1e-3)


def test_a_flattened_pin_leaves_room_towards_the_other_pin_only() -> None:
    whole, flat = (
        draw("locating_pin", {**LOCATING, "type": kind}) for kind in ("round", "diamond")
    )
    head = flat & hole_cutter({"d": 40, "depth": None, "head": None}, 4).moved(
        type(flat.location)((0, 0, 4))
    )
    size = head.bounding_box().size
    assert pytest.approx(8, abs=1e-3) == size.Y
    assert size.X < 7
    assert flat.volume < whole.volume
    assert pytest.approx(19, abs=1e-3) == whole.bounding_box().size.Z


def test_a_pin_with_a_thread_has_it_in_its_top() -> None:
    plain = {"d": 8, "length": 32, "c": 2.6}
    pulled = {**plain, "thread": "M5", "drill": 4.2, "threadDeep": 8, "drillDeep": 12, "sink": 5.3}
    gone = draw("dowel_pin", plain).volume - draw("dowel_pin", pulled).volume
    assert gone == pytest.approx(math.pi * 2.1**2 * 12, rel=0.1)


def test_a_slot_is_said_by_its_width_and_length() -> None:
    slot = {**hole(8), "long": 2}
    (one,) = planned_holes(
        [
            port(
                "pins",
                [0, 0, 10],
                UP,
                hole=slot,
                fit=fit(8, "F8", 0.035, 0.013, "Keeps it straight"),
            )
        ]
    )
    (row,) = hole_rows(one)
    assert Sign.DIAMETER not in row
    assert "".join(run for run in row if isinstance(run, str)) == "8 F8 x 10 THRU"
