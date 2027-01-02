"""The cylinders as drawn, against the letters of the maker's data sheets (DSBC page 21, ADN page 19)."""

import math

import pytest
from build123d import Axis, GeomType
from kinemate_maker.stock import draw

BODY = {
    "bore": 32, "stroke": 50, "rod": 12, "tg": 32.5, "e": 45, "mountDrill": 5, "deep": 16,
    "length": 144, "spigot": 30, "spigotHigh": 10, "nose": 18, "rearHigh": 4, "wh": 25, "g": 28,
    "port": "G1/8", "portDrill": 8.8, "portD": 9.73, "portDeep": 9, "portAt": 19.5,
    "portOff": 5.25, "cushion": 6, "cushionAt": 13, "cushionOff": 5.7, "coverHead": 11,
    "coverKey": 6, "keyDeep": 5, "grooves": [180],
}  # fmt: skip
ROD = {
    "bore": 32, "stroke": 50, "rod": 12, "wh": 25, "am": 22, "kk": "M10x1.25", "d": 10,
    "length": 144, "g": 28, "nose": 18, "rodKey": 10, "nut": 5, "nutKey": 17,
}  # fmt: skip


def rounds(part, d, axis):
    return [
        f
        for f in part.faces().filter_by(GeomType.CYLINDER)
        if abs(2 * f.radius - d) < 1e-3
        and abs(f.axis_of_rotation.direction.dot(axis.direction)) > 0.999
    ]


def test_standard_cylinder_has_the_sizes_of_the_sheet():
    made = draw("cylinder_body", BODY)
    box = made.bounding_box()
    assert pytest.approx((45, 45), abs=0.01) == (box.size.X, box.size.Y)
    assert pytest.approx((-148, 18), abs=0.01) == (box.min.Z, box.max.Z)
    ports = {
        (round(f.axis_of_rotation.position.Y, 2), round(f.axis_of_rotation.position.Z, 2))
        for f in rounds(made, 8.8, Axis.X)
    }
    # The air comes in PL from each end, U1 beside the middle, on opposite sides of it.
    assert ports == {(-5.25, -19.5), (5.25, -124.5)}
    threads = {
        (round(f.axis_of_rotation.position.X, 2), round(f.axis_of_rotation.position.Y, 2))
        for f in rounds(made, 5, Axis.Z)
    }
    assert threads == {(x, y) for x in (-16.25, 16.25) for y in (-16.25, 16.25)}


def test_rod_runs_free_in_its_cylinder_and_its_nut_has_its_key():
    body, rod = draw("cylinder_body", BODY), draw("cylinder_rod", ROD)
    for way in (0, 25, 50):
        hit = body & rod.moved(rod.location.__class__((0, 0, way)))
        assert hit is None or sum(s.volume for s in hit.solids()) < 1e-6
    # One step further and the piston runs into the cover.
    hit = body & rod.moved(rod.location.__class__((0, 0, 51)))
    assert sum(s.volume for s in hit.solids()) > 100
    flat = [f for f in rod.faces().filter_by(GeomType.PLANE) if 25 < f.center().Z < 30]
    wide = max(math.hypot(f.center().X, f.center().Y) for f in flat)
    assert 2 * wide == pytest.approx(17, abs=0.01)


def test_compact_cylinder_has_wide_starts_before_its_threads():
    made = draw(
        "compact_cylinder_body",
        {
            "bore": 32, "stroke": 50, "rod": 12, "tg": 32.5, "e": 47, "mountDrill": 5, "deep": 26,
            "mountHead": {"d": 9, "depth": 5}, "length": 94, "wh": 6, "g": 15, "port": "G1/8",
            "portDrill": 8.8, "portD": 9.73, "portDeep": 9, "portAt": 8.2, "portOff": 6, "pin": 9,
            "pinDeep": 2.1, "grooves": [[90, 0], [180, 8], [180, -8], [270, 0]],
        },
    )  # fmt: skip
    box = made.bounding_box()
    assert pytest.approx((47, 47, 94), abs=0.01) == (box.size.X, box.size.Y, box.size.Z)
    wide = rounds(made, 9, Axis.Z)
    # Four at each end, and the one for a centring pin at the rear.
    assert len({(round(f.center().X), round(f.center().Y), f.center().Z > -47) for f in wide}) == 9
