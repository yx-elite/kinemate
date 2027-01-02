"""Guided cylinders and rotary drives as drawn, against the letters of the maker's data sheets (DFM page 31, DRRD page 47)."""

import math

import pytest
from build123d import Axis, GeomType, Location
from kinemate_maker.stock import draw

GUIDED = {
    "bore": 32, "inside": 32, "stroke": 50, "rod": 12, "length": 98, "g": 16, "guide": 20,
    "guides": 78, "behind": 17, "guideForce": 150, "guideTorque": 5.8, "guideBend": 21, "w": 110,
    "low": -22, "top": 27, "mountDrill": 6.8, "sink": {"d": 11, "depth": 6.8}, "centre": {"d": 12,
    "depth": 2.6}, "mountX": 21.5, "rows": [29, 69], "rearDrill": 5, "rearDeep": 12, "rearX": 35,
    "rearY": [-16, 21], "pin": {"d": 9, "depth": 2.1}, "pinX": 22.5, "pinY": 2.5, "port": "G1/8",
    "portDrill": 8.8, "portD": 9.73, "portDeep": 9, "portAt": 17, "portOff": 26, "portRear": 12,
    "code": "DFM-32-50-P-A-GF",
}  # fmt: skip
PLATE = {
    "bore": 32, "inside": 32, "stroke": 50, "rod": 12, "length": 98, "g": 16, "guide": 20,
    "guides": 78, "behind": 17, "guideForce": 150, "guideTorque": 5.8, "guideBend": 21, "w": 108,
    "low": -21, "top": 26, "from": 2, "to": 16, "drill": 5, "centre": {"d": 9, "depth": 2.1},
    "holeX": 20, "holeY": [-13.5, 16.5],
}  # fmt: skip
HOUSING = {
    "size": 25, "long": 110, "cover": 11, "w": 73.2, "coverW": 71.5, "h": 41.4, "housing": 41,
    "ring": 38.25, "flange": 63, "hub": 8, "through": 10.5, "torque": 5.1, "inertia": 1500,
    "mountX": 40, "mount": {"drill": 5, "d": 12, "deep": 2.6}, "mountDeep": 18, "sink": {"d": 10,
    "depth": 5.7}, "pins": [[-49, -16.5], [-49, 16.5], [49, -16.5], [49, 16.5]], "pin": {"d": 9,
    "depth": 2.1}, "extra": [[-49, -7], [-49, 7], [49, -7], [49, 7]], "extraHole": {"d": 3.3,
    "depth": 7}, "absorber": 16, "absorbers": 16.125, "absorberOut": 63, "port": "M5",
    "portDrill": 4.2, "portD": 5, "portDeep": 5, "portAt": 20.5, "portOff": 10, "code":
    "DRRD-25-180-FH-Y9A",
}  # fmt: skip
FLANGE = {
    "size": 25, "flange": 63, "ring": 38.25, "out": 3.3, "step": 0.5, "hub": 8, "circle": 26,
    "hole": {"drill": 4.2, "d": 9, "deep": 2.1}, "deep": 6.6, "more": {"drill": 4.2, "deep": 5.5},
    "centre": {"d": 15, "depth": 3.1}, "through": 10.5, "torque": 5.1, "inertia": 1500,
}  # fmt: skip


def spots(part, d, axis, ways):
    """Where the round walls of this diameter stand, seen along `axis`, by two of their coordinates."""
    return {
        tuple(round(getattr(f.axis_of_rotation.position, way), 2) for way in ways)
        for f in part.faces().filter_by(GeomType.CYLINDER)
        if abs(2 * f.radius - d) < 1e-3
        and abs(f.axis_of_rotation.direction.dot(axis.direction)) > 0.999
    }


def hit(a, b):
    both = a & b
    return sum(s.volume for s in both.solids()) if both else 0


def test_guided_cylinder_has_the_sizes_of_the_sheet():
    made = draw("guided_cylinder_body", GUIDED)
    box = made.bounding_box()
    # B1 x H1 x L2, with the axis H4 over the mounting face.
    assert pytest.approx((110, 49, 98), abs=0.01) == (box.size.X, box.size.Y, box.size.Z)
    assert pytest.approx(-22, abs=0.01) == box.min.Y
    # D1 is M8: B8 apart, L8 and L9 from the front. The same places have the counterbore D2.
    rows = {(x, z) for x in (-21.5, 21.5) for z in (-29, -69)}
    assert spots(made, 6.8, Axis.Y, "XZ") == rows
    assert spots(made, 11, Axis.Y, "XZ") == rows
    assert spots(made, 12, Axis.Y, "XZ") == {(-21.5, -29), (21.5, -29)}
    # D4 in the rear: B6 x H6, H5 over the mounting face.
    assert spots(made, 5, Axis.Z, "XY") == {(x, y) for x in (-35, 35) for y in (-16, 21)}


def test_guided_plate_runs_free_over_its_stroke_and_its_rods_stand_out_behind():
    body, plate = draw("guided_cylinder_body", GUIDED), draw("guided_cylinder_plate", PLATE)
    for way in (0, 25, 50):
        assert hit(body, plate.moved(Location((0, 0, way)))) < 1e-6
    assert hit(body, plate.moved(Location((0, 0, 51)))) > 50
    # L7 behind the body, and L4 in front of it.
    assert pytest.approx(-98 - 17, abs=0.01) == plate.bounding_box().min.Z
    assert pytest.approx(16, abs=0.01) == plate.bounding_box().max.Z
    assert {(-39, 0), (39, 0)} <= spots(plate, 20, Axis.Z, "XY")
    assert spots(plate, 9, Axis.Z, "XY") == {(x, y) for x in (-20, 20) for y in (-13.5, 16.5)}


def test_rotary_drive_has_the_sizes_of_the_sheet_and_its_flange_turns_free():
    body, flange = draw("rotary_drive_body", HOUSING), draw("rotary_drive_flange", FLANGE)
    box = body.bounding_box()
    # L13 and the absorbers' L4, B1, and H1 up to the flange.
    assert pytest.approx((132 + 63, 73.2, 41.4), abs=0.01) == (box.size.X, box.size.Y, box.size.Z)
    assert spots(body, 12, Axis.Z, "XY") == {(-40, 0), (40, 0)}
    assert pytest.approx(44.7, abs=0.01) == flange.bounding_box().max.Z + 41.4
    r = 13
    threads = {
        (round(r * math.cos(a), 2) + 0, round(r * math.sin(a), 2) + 0) for a in (0, math.pi / 2)
    }
    assert threads <= spots(flange, 9, Axis.Z, "XY")
    for turn in (0, 30):
        assert hit(body, flange.moved(Location((0, 0, 41.4), (0, 0, turn)))) < 1e-6


def test_an_older_plan_keeps_the_outline_it_was_made_with():
    old = {"torque": 15, "w": 80, "d": 80, "h": 90, "base": 60, "baseThread": "M6", "deep": 12}
    assert pytest.approx(90) == draw("rotary_drive_body", old).bounding_box().size.Z


STOPPER = {
    "bore": 50, "stroke": 30, "rod": 32, "guide": 26, "flangeHigh": 17.5, "w": 93, "holes": 36.5,
    "hole": 9, "sink": {"d": 14, "depth": 5}, "barrel": 64, "rib": 7, "long": 91, "port": "G1/8",
    "portDrill": 8.8, "portD": 9.73, "portDeep": 9, "portAt": 8.75, "portOff": 8.5,
}  # fmt: skip
HEAD = {
    "bore": 50, "stroke": 30, "rod": 32, "guide": 26, "flangeHigh": 17.5, "long": 91, "head": 32,
    "pivotX": 14, "pivot": 64.55, "arm": 36.3, "leans": 7.92, "roller": 20, "rollerWide": 8,
    "between": 20, "wide": 43,
}  # fmt: skip


def test_stopper_has_the_sizes_of_the_sheet_and_goes_down_by_its_stroke():
    body, head = draw("stopper_cylinder_body", STOPPER), draw("stopper_cylinder_head", HEAD)
    assert pytest.approx(91 + 17.5, abs=0.01) == body.bounding_box().size.Z
    assert spots(body, 9, Axis.Z, "XY") == {(x, y) for x in (-36.5, 36.5) for y in (-36.5, 36.5)}
    # H2 over the lower face of the flange, L1 + L2 beside the axis, where the load rests.
    assert (19, 100.5) in spots(head, 20, Axis.Y, "XZ")
    assert pytest.approx(118 + 10, abs=0.01) == head.bounding_box().max.Z + 17.5
    for way in (0, -15, -30):
        assert hit(body, head.moved(Location((0, 0, 17.5 + way)))) < 1e-6
