"""What screws into the air connections of a drive."""

import pytest
from build123d import Location, Pos
from kinemate_maker.stock import draw

#: One of each form, as the page works its sizes out.
TURNED = {"tube": 6, "body": 13.8, "axis": 13.5, "reach": 25.7, "flats": 12}
FITTINGS = {
    "flow_control": {"inside": 5.05, "high": 26.5, "wide": 12.5, **TURNED},
    "elbow": {"inside": 4.2, "high": 23.65, "wide": 12.5, **TURNED, "axis": 17.4, "flats": 13},
    "straight": {"inside": 4.2, "high": 16.4, "wide": 13, "tube": 6, "flats": 13},
    "plug": {"inside": 6.4, "high": 4.6, "wide": 14, "key": 5},
    "silencer": {"inside": 5.5, "high": 30.4, "wide": 15.2},
}


@pytest.mark.parametrize("form", FITTINGS)
def test_a_fitting_stands_out_and_goes_in_as_its_sheet_says(form):
    sizes = {"form": form, "drill": 8.8, **FITTINGS[form]}
    made = draw("air_fitting", sizes)
    box = made.bounding_box()
    # Across its corners a hexagon is a little wider than its spanner.
    wide = sizes.get("reach", sizes["wide"] / 2 * (1.155 if form == "straight" else 1))
    assert pytest.approx([-sizes["inside"], sizes["high"], wide], abs=0.02) == [
        box.min.Z,
        box.max.Z,
        box.max.X,
    ]


def test_a_fitting_sits_in_the_hole_of_its_drive_and_cuts_nothing():
    port = {"port": "G1/8", "portDrill": 8.8, "portD": 9.73, "portDeep": 9}
    body = draw(
        "compact_cylinder_body",
        {
            **{"bore": 32, "stroke": 50, "rod": 12, "tg": 32.5, "e": 47, "length": 94, "wh": 6},
            **{"mountDrill": 5, "deep": 16, "mountHead": {"d": 9, "depth": 5}, "g": 15},
            **{**port, "portAt": 8.2, "portOff": 6, "pin": 9, "pinDeep": 2.1},
            "grooves": [[90, 0], [180, 8], [180, -8], [270, 0]],
        },
    )
    flow = draw("air_fitting", {"form": "flow_control", "drill": 8.8, **FITTINGS["flow_control"]})
    placed = Pos(23.5 - 0.3, -6, -8.2) * Location((0, 0, 0), (0, 90, 0)) * flow
    shared = body & placed
    assert sum(s.volume for s in shared.solids() if shared) < 0.5
    assert body.distance_to(placed) < 0.01
