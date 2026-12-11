"""The fastener rule: sure by name, maybe by shape, and never a pin, key or spring."""

from __future__ import annotations

import pytest
from kinemate_test_machines.cad import box, compound, cut, cylinder, prism_xz
from kinemate_worker.fasteners import fastener, looks_like_fastener

SCREW = compound(cylinder(0, 0, 0, "Y", 5, 6), cylinder(0, -16, 0, "Y", 3, 16))
WASHER = cut(cylinder(0, 0, 0, "Y", 6, 1.6), cylinder(0, -1, 0, "Y", 3.2, 4))
HEXAGON = [(5.5, 0), (2.75, 4.76), (-2.75, 4.76), (-5.5, 0), (-2.75, -4.76), (2.75, -4.76)]
NUT = cut(prism_xz(HEXAGON, 0, 5), cylinder(0, -1, 0, "Y", 3.2, 7))
PIN = cylinder(0, 0, 0, "Y", 3, 20)
BLOCK = box(0, 0, 0, 20, 10, 10)


@pytest.mark.parametrize(
    "name",
    [
        "SHCS M6x16",
        "Washer M6",
        "Hex Nut M6",
        "ISO 4762 M5x20",
        "DIN 912 - M8 x 25",
        "FW 6",
        "HALF ROUND NUT M5",
        "NAT_M4",
        "Sechskantschraube",
    ],
)
def test_a_standard_name_is_a_sure_fastener_whatever_its_shape(name: str) -> None:
    assert fastener(name, BLOCK, 20) == "sure"


@pytest.mark.parametrize(
    "name",
    [
        "Dowel Pin 6x20",
        "Circlip DIN 471",
        "SnapRing 12",
        "Spring Washer Pin",
        "Wall plug HLC",
        "Key 5x5",
        "Schraubenfeder",
        "Zylinderstift",
    ],
)
def test_a_name_for_something_else_is_never_a_fastener_even_shaped_as_one(name: str) -> None:
    assert fastener(name, SCREW, 22) is None


@pytest.mark.parametrize("shape", [SCREW, WASHER, NUT], ids=["screw", "washer", "nut"])
def test_a_part_shaped_as_a_screw_washer_or_nut_with_a_plain_name_is_a_maybe(shape) -> None:
    assert looks_like_fastener(shape)
    assert fastener("Part 17", shape, 22) == "maybe"


@pytest.mark.parametrize(
    "shape",
    [PIN, BLOCK, compound(cylinder(0, 0, 0, "Y", 30, 6), cylinder(0, -200, 0, "Y", 20, 200))],
    ids=["pin", "block", "big shaft with a head"],
)
def test_a_pin_a_block_or_anything_big_is_not_a_fastener_by_shape(shape) -> None:
    assert fastener("Part 17", shape, 20) is None


def test_a_ring_whose_hole_is_too_small_to_see_is_no_washer() -> None:
    assert not looks_like_fastener(
        cut(cylinder(0, 0, 0, "Y", 10, 1.6), cylinder(0, -1, 0, "Y", 0.004, 4))
    )


def test_a_small_plate_full_of_holes_is_no_fastener() -> None:
    holes = [cylinder(x * 4 + 2, -1, z * 4 + 2, "Y", 1, 4) for x in range(10) for z in range(10)]
    plate = cut(box(0, 0, 0, 40, 2, 40), compound(*holes))
    assert not looks_like_fastener(plate)
