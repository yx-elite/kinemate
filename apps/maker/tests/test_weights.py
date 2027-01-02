"""The parts list and the drawing weigh a part by what the plan says of its material, and say so when nobody knows it."""

from pathlib import Path

import pytest
from build123d import Box
from kinemate_maker.build import keep
from kinemate_maker.drawing.title import mass_words


def test_both_weigh_it_the_same(tmp_path: Path) -> None:
    part = {"material": "S235JR, galvanized", "density": 7.85, "mass": None}
    assert keep(Box(100, 100, 100).solid(), part, tmp_path)["mass"] == pytest.approx(7.85)
    assert mass_words(part, 1e6) == "about 7.85 kg"


def test_an_unknown_material_is_never_something_else(tmp_path: Path) -> None:
    part = {"material": "Unobtainium", "density": None, "mass": None}
    assert keep(Box(10, 10, 10).solid(), part, tmp_path)["mass"] is None
    assert mass_words(part, 1000.0) == "unknown"
