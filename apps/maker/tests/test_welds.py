"""The seams of welded parts, found on their real solids, and how their drawing says them."""

from typing import Any

import pytest
from kinemate_maker.drawing.seams import weld_notes
from kinemate_maker.welds import told
from kinemate_maker.welds import welded as weldings

GRADE = {"name": "S235", "tube": "S235JRH", "yield": 235, "ultimate": 360, "beta": 0.8}


def plate(name: str, low: list[float], high: list[float]) -> dict[str, Any]:
    return {"shape": "box", "from": low, "to": high, "name": name}


def post(wall: float = 5, low: float = 15, high: float = 215) -> dict[str, Any]:
    tube = {"form": "square", "b": 100, "h": 100, "t": wall, "r": 2 * wall, "ri": wall}
    return plate("Post", [-50, -50, low], [50, 50, high]) | {
        "tube": tube | {"axis": [0, 0, 1], "wide": [1, 0, 0], "code": "x", "standard": None}
    }


def welded(blocks: list[dict[str, Any]], throat: float = 3.5) -> dict[str, Any]:
    pieces = [
        {"name": one["name"], "block": k, "wedge": None, "kind": "tube" if "tube" in one else "plate", "thick": 5, "mark": k + 1}
        for k, one in enumerate(blocks)
    ]  # fmt: skip
    throats = [[throat] * len(blocks)] * len(blocks)
    seams = {"pieces": pieces, "welds": [], "throats": throats, "milled": [], "grade": GRADE}
    return {"id": "p", "name": "P", "kind": "made", "how": "welded", "material": "S235JR", "blocks": blocks, "features": [], "ports": [], "weldment": seams}  # fmt: skip


def test_a_tube_on_a_wide_plate_gets_one_fillet_all_round() -> None:
    found = told(welded([plate("Foot", [-90, -90, 0], [90, 90, 15]), post()]))
    assert found["faults"] == []
    (weld,) = found["welds"]
    assert (weld["kind"], weld["a"], weld["round"]) == ("fillet", 3.5, True)
    # Its length is the tube's outline: four sides and the four round corners between them.
    assert weld["length"] == pytest.approx(4 * 80 + 2 * 3.14159 * 10, abs=1)


@pytest.mark.parametrize(
    ("blocks", "why"),
    [
        ([plate("Foot", [-52, -52, 0], [52, 52, 15]), post()], "finds 2.0"),
        ([plate("Foot", [-90, -90, 0], [90, 90, 15]), post(low=20)], "don't meet"),
    ],
    ids=["no room for the bead", "a gap"],
)
def test_says_what_is_wrong_with_a_seam(blocks: list[dict[str, Any]], why: str) -> None:
    assert why in " ".join(told(welded(blocks))["faults"])


def test_nobody_welds_inside_a_closed_box() -> None:
    walls = [
        plate("Bottom", [0, 0, 0], [200, 200, 10]),
        plate("Left", [0, 0, 10], [10, 200, 110]),
        plate("Right", [190, 0, 10], [200, 200, 110]),
        plate("Front", [10, 0, 10], [190, 10, 110]),
        plate("Back", [10, 190, 10], [190, 200, 110]),
        plate("Lid", [0, 0, 110], [200, 200, 120]),
        plate("Inside", [95, 20, 10], [105, 180, 100]),
    ]
    faults = told(welded(walls, 6))["faults"]
    assert faults
    assert all("Inside" in one for one in faults)


def test_the_drawing_names_its_standards() -> None:
    part = welded([plate("Foot", [-90, -90, 0], [90, 90, 15]), post()])
    notes = " ".join(weld_notes(part, weldings(part)))
    assert "ISO 2553, system A" in notes
    assert "ISO 5817-C" in notes
    assert "ISO 13920-BF" in notes
