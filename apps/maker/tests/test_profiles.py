"""Aluminium profiles against the numbers of the maker's page, and what joins them against real slots."""

import json
import subprocess
from functools import cache
from pathlib import Path
from typing import Any

import pytest
from build123d import Part, Pos, Rot
from kinemate_maker.build import keep
from kinemate_maker.profiles import section
from kinemate_maker.stock import draw


@cache
def sizes(item: str, chosen: str) -> dict[str, Any]:
    """The sizes the plan's list gives a part."""
    stock = Path(__file__).parents[3] / "packages/make/src/stock.ts"
    code = f"import {{ stockPart }} from {json.dumps(stock.as_uri())}; console.log(JSON.stringify(stockPart({json.dumps(item)}, {chosen}).sizes))"
    done = subprocess.run(
        ["node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", code],
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(done.stdout)


#: mm² of each section, as the maker's own files measure.
AREAS = {
    ("30x30", "standard"): 345,
    ("40x40", "standard"): 686,
    ("40x40", "light"): 559,
    ("40x80", "standard"): 1210,
    ("40x80", "light"): 1022,
    ("80x80", "standard"): 1973,
}


@pytest.mark.parametrize(("profile", "area"), AREAS.items())
def test_a_section_has_the_area_of_the_maker(profile: tuple[str, str], area: float) -> None:
    size, kind = profile
    made = sizes("profile", json.dumps({"size": size, "type": kind, "length": 100}))
    assert section(made).area == pytest.approx(area, rel=0.01)
    assert made["area"] == area


def part(item: str, chosen: dict[str, str | int]) -> Part:
    return draw(item, sizes(item, json.dumps(chosen)))


def shared(size: str, kind: str, item: str, chosen: dict[str, str | int]) -> float:
    """mm³ that a part and the right side of a profile share, when it lies in the middle of that side's slot."""
    profile = part("profile", {"size": size, "type": kind, "length": 100})
    # z out of the face, x along the slot.
    there = Pos(int(size[:2]) / 2, 0, 50) * Rot(0, 90, 0) * Rot(0, 0, 180)
    return (profile & (there * part(item, chosen))).volume


@pytest.mark.parametrize(
    ("size", "kind", "cell"),
    [("30x30", "standard", "30"), ("40x40", "standard", "40"), ("40x40", "light", "40")],
)
def test_what_is_made_for_a_slot_fits_it(size: str, kind: str, cell: str) -> None:
    for nut in ("half_round", "rhombus", "spring"):
        assert shared(size, kind, "slot_nut", {"type": nut, "for": cell, "thread": "M6"}) < 0.5
    gusset = "28x35" if cell == "30" else "40x40"
    assert shared(size, kind, "gusset", {"size": gusset}) < 0.5


def test_a_hammer_head_bolt_holds_a_gusset_with_its_flanged_nut() -> None:
    bolt, nut = part("hammer_bolt", {}), part("flange_nut", {"thread": "M8"})
    for kind in ("standard", "light"):
        assert shared("40x40", kind, "hammer_bolt", {}) < 0.5
    made = sizes("gusset", json.dumps({"size": "40x40"}))
    at = Pos(made["at"], 0, 0)
    gusset = part("gusset", {"size": "40x40"})
    # Both legs have theirs, and neither stands in the other, whichever way round the nuts are.
    for turn in (0, 15, 30):
        on = at * Pos(0, 0, made["thick"]) * Rot(0, 0, turn) * nut
        other = Rot(0, -90, 0) * Rot(180, 0, 0) * on
        assert (gusset & on).volume < 0.5
        assert (on & other).volume < 0.01
        assert (on & (Rot(0, -90, 0) * Rot(180, 0, 0) * at * bolt)).volume < 0.01
    assert (gusset & (at * bolt)).volume < 0.5
    # The whole nut is on, and the bolt comes out of it.
    top = made["thick"] + nut.bounding_box().max.Z
    assert top + 1.25 < bolt.bounding_box().max.Z
    wide = nut.bounding_box().size
    assert (pytest.approx(17.9, abs=0.01), pytest.approx(8, abs=0.01)) == (wide.X, wide.Z)


def test_a_wrong_nut_is_found_in_the_real_shape() -> None:
    wrong = {"type": "half_round", "thread": "M6"}
    assert shared("30x30", "standard", "slot_nut", {**wrong, "for": "40"}) > 50
    assert shared("40x40", "standard", "slot_nut", {**wrong, "for": "30"}) > 50
    assert shared("40x40", "standard", "gusset", {"size": "43x42"}) > 20


def test_a_profile_weighs_what_its_section_does(tmp_path: Path) -> None:
    solid = part("profile", {"size": "40x40", "length": 1000})
    kept = keep(solid.solids()[0], {"density": 2.7}, tmp_path)
    assert kept["mass"] == pytest.approx(1.85, rel=0.01)
