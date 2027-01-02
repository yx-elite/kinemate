"""The DWG has everything of the sheet, and a fault in it is found. Needs the program in `apps/dwg`."""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path as File

import pytest
from kinemate_maker.drawing import dwg
from kinemate_maker.drawing.dxf import write_dxf
from kinemate_maker.drawing.sheet import Arc, Circle, Fill, Layer, Line, Path, Sheet, Text

pytestmark = pytest.mark.skipif(dwg.program() is None, reason="apps/dwg is not built")

ITEMS = [
    Line((10, 10), (90, 10), Layer.OUTLINE),
    Line((10, 20), (90, 20), Layer.CENTRE),
    Line((10, 22), (15, 22), Layer.CENTRE),
    Line((10, 30), (90, 30), Layer.HIDDEN),
    Circle((50, 50), 12.5, Layer.OUTLINE),
    Arc((50, 50), 20, 350, 80, Layer.THIN),
    Path(((5, 5), (100, 5), (100, 90)), Layer.FRAME, closed=True),
    Fill(((1, 1), (2, 3), (4, 1))),
    Fill(((1, 1), (2, 3), (4, 1), (3, 0))),
    Text((20, 60), "⌀12 H7 ±0.1 × 45° Ra 3.2 µm é", 3.5, 20),  # noqa: RUF001
    Text((20, 70), "42", 3.5, 8, turn=90, bold=True),
    Text((20, 80), "grey", 2.5, 8, grey=True),
]


def _sheet(items: list) -> Sheet:
    return Sheet("A4", 297, 210, items=items)


def test_every_thing_comes_back_as_it_was(tmp_path: File) -> None:
    sheet = _sheet(ITEMS)
    write_dxf(sheet, tmp_path / "a.dxf")
    assert dwg.write_dwg(sheet, tmp_path / "a.dxf", tmp_path / "a.dwg") is None
    assert (tmp_path / "a.dwg").read_bytes()[:6] == b"AC1024"


@pytest.mark.parametrize(
    ("at", "fault", "says"),
    [
        (0, {"b": (90, 10.01)}, "moved"),
        (1, {"layer": Layer.THIN}, "on the layer centre"),
        (2, {"b": (90, 22)}, "moved"),
        (4, {"r": 12.6}, "moved"),
        (5, {"end": 81}, "moved"),
        (6, {"closed": False}, "moved"),
        (9, {"words": "⌀12 H8"}, "the words"),
        (10, {"turn": 0}, "moved"),
        (10, {"bold": False}, "the style"),
        (11, {"grey": False}, "the colour"),
    ],
)
def test_a_fault_is_found(tmp_path: File, at: int, fault: dict, says: str) -> None:
    """The file shows one thing that is not as the sheet has it."""
    write_dxf(_sheet(ITEMS), tmp_path / "a.dxf")
    asked = [replace(item, **fault) if k == at else item for k, item in enumerate(ITEMS)]
    why = dwg.write_dwg(_sheet(asked), tmp_path / "a.dxf", tmp_path / "a.dwg")
    assert why and says in why
    assert list(tmp_path.glob("*.dwg")) == []


def test_a_thing_that_is_lost_or_a_thick_line_that_is_thin_is_found(tmp_path: File) -> None:
    write_dxf(_sheet(ITEMS[:-1]), tmp_path / "a.dxf")
    assert "more things" in (
        dwg.write_dwg(_sheet(ITEMS), tmp_path / "a.dxf", tmp_path / "a.dwg") or ""
    )
    thick = replace(_sheet(ITEMS[:-1]), thick=0.7)
    assert "looks like" in (dwg.write_dwg(thick, tmp_path / "a.dxf", tmp_path / "a.dwg") or "")
