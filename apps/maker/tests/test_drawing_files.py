"""The three files: a round edge stays a circle in each, and each can be read by other programs."""

from __future__ import annotations

import math
import re
import zlib
from pathlib import Path
from xml.etree import ElementTree

import ezdxf
import pytest
from kinemate_maker.drawing.dxf import write_dxf
from kinemate_maker.drawing.pdf import write_pdf
from kinemate_maker.drawing.sheet import Arc, Circle, Layer, Line, Sheet, Text
from kinemate_maker.drawing.svg import write_svg
from test_drawing_parts import sheet_of

SVG = "{http://www.w3.org/2000/svg}"


@pytest.fixture
def small() -> Sheet:
    sheet = Sheet("A4", 297, 210, "Plate (1) \\ A")
    sheet.items += [
        Circle((50, 40), 10, Layer.OUTLINE),
        Arc((100, 40), 20, 30, 300, Layer.HIDDEN),
        Line((0, 0), (80, 0), Layer.CENTRE),
        Text((20, 30), "M6 (2x) 45°", 3.5, 20),
        Text((20, 50), "90", 3.5, 4, turn=90),
    ]
    return sheet


def page_of(file: Path) -> str:
    raw = file.read_bytes()
    found = re.search(rb"/Length (\d+) /Filter /FlateDecode >>\nstream\n", raw)
    assert found
    return zlib.decompress(raw[found.end() : found.end() + int(found[1])]).decode("latin-1")


def test_the_index_of_the_pdf_points_at_its_objects(small: Sheet, tmp_path: Path) -> None:
    write_pdf(small, tmp_path / "a.pdf")
    raw = (tmp_path / "a.pdf").read_bytes()
    table = int(raw.split(b"startxref\n")[1].split()[0])
    places = re.findall(rb"(\d{10}) 00000 n", raw[table:])
    assert len(places) == 7
    for k, place in enumerate(places, 1):
        assert raw[int(place) :].startswith(f"{k} 0 obj".encode())
    assert b"(M6 \\(2x\\) 45\\260)" in page_of(tmp_path / "a.pdf").encode("latin-1")


def test_a_circle_in_the_pdf_is_four_curves_that_keep_its_radius(
    small: Sheet, tmp_path: Path
) -> None:
    write_pdf(small, tmp_path / "a.pdf")
    row = next(line for line in page_of(tmp_path / "a.pdf").splitlines() if line.endswith("h S"))
    numbers = [float(n) for n in re.findall(r"-?[\d.]+", row.split("d ")[1])]
    points = list(zip(numbers[::2], numbers[1::2], strict=True))
    assert len(points) == 1 + 4 * 3
    for k in range(0, 12, 3):
        p, a, b, q = points[k : k + 4]
        for t in (0.25, 0.5, 0.8):
            parts = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3)
            x, y = (sum(w * c[i] for w, c in zip(parts, (p, a, b, q), strict=True)) for i in (0, 1))
            assert math.dist((x, y), (50, 40)) == pytest.approx(10, abs=0.004)


def test_the_dxf_has_real_arcs_on_named_layers_in_mm(small: Sheet, tmp_path: Path) -> None:
    write_dxf(small, tmp_path / "a.dxf")
    doc = ezdxf.readfile(tmp_path / "a.dxf")
    assert not doc.audit().has_errors
    assert doc.dxfversion == "AC1024"
    assert doc.header["$INSUNITS"] == 4
    space = doc.modelspace()
    (circle,), (arc,) = space.query("CIRCLE"), space.query("ARC")
    assert (circle.dxf.radius, circle.dxf.layer) == (10, "outline")
    assert (arc.dxf.start_angle, arc.dxf.end_angle, arc.dxf.layer) == (30, 300, "hidden")
    assert doc.layers.get("outline").dxf.lineweight == 50
    assert doc.layers.get("dimension").dxf.lineweight == 25
    assert doc.layers.get("centre").dxf.linetype == "KINEMATE_CENTRE"


def test_the_svg_takes_its_looks_from_the_page(small: Sheet, tmp_path: Path) -> None:
    write_svg(small, tmp_path / "a.svg")
    text = (tmp_path / "a.svg").read_text(encoding="utf-8")
    root = ElementTree.fromstring(text)
    assert root.get("viewBox") == "0 0 297 210"
    assert root.get("stroke") == "currentColor"
    assert not re.search(r"#[0-9a-fA-F]{3}|vector-effect|<rect|<style|<script", text)
    circle = root.find(f".//{SVG}circle")
    assert circle is not None
    assert (circle.get("cx"), circle.get("cy"), circle.get("r")) == ("50", "170", "10")
    # From 30 to 300 degrees is the long way round, against the clock on paper.
    assert "A20 20 0 1 0" in text


def test_holes_stay_circles_in_every_file() -> None:
    """The base plate has six holes of 6.6, drawn 1:2, and four corners of 8."""
    _, out = sheet_of("base")
    space = ezdxf.readfile(out / "drawing.dxf").modelspace()
    circles = [one.dxf.radius for one in space.query('CIRCLE[layer=="outline"]')]
    assert sum(abs(r - 1.65) < 0.001 for r in circles) == 6
    arcs = [one.dxf.radius for one in space.query('ARC[layer=="outline"]')]
    assert sum(abs(r - 4) < 0.001 for r in arcs) == 4
    root = ElementTree.parse(out / "drawing.svg").getroot()
    in_svg = [float(one.get("r", 0)) for one in root.iter(f"{SVG}circle")]
    assert sum(abs(r - 1.65) < 0.001 for r in in_svg) >= 6
    assert not any(one.text != (one.text or "").strip() for one in root.iter(f"{SVG}text"))


def test_the_signs_of_a_drawing_are_never_letters() -> None:
    for name in ("base", "housing", "shaft"):
        text = (sheet_of(name)[1] / "drawing.svg").read_text(encoding="utf-8")
        assert not re.search("[øØ⌴↧⌖⏥⟂∥]", text)


def test_an_a2_sheet_has_thicker_lines() -> None:
    doc = ezdxf.readfile(sheet_of("table")[1] / "drawing.dxf")
    assert doc.layers.get("outline").dxf.lineweight == 70
    assert doc.layers.get("dimension").dxf.lineweight == 35
