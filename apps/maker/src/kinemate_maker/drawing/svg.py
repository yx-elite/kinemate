"""Writes the sheet as an SVG that a web page can show in light and in dark.

Every colour is the page's own (`currentColor`) and there is no ground, so the drawing takes the
words' colour of the place it stands in. Its words are in the page's font, squeezed to the width
we planned for them, so they never run into a line.
"""

from __future__ import annotations

from html import escape
from pathlib import Path as File

from .sheet import (
    Arc,
    Circle,
    Fill,
    Item,
    Layer,
    Line,
    Path,
    Point,
    Sheet,
    Text,
    dashes_of,
    round_point,
)


def _n(value: float) -> str:
    words = f"{value:.3f}".rstrip("0").rstrip(".")
    return "0" if words == "-0" else words


class _Writer:
    """SVG counts y downwards, so every point is turned over at the foot of the sheet."""

    def __init__(self, sheet: Sheet) -> None:
        self.height = sheet.height

    def at(self, point: Point) -> tuple[str, str]:
        return _n(point[0]), _n(self.height - point[1])

    def row(self, points: tuple[Point, ...], closed: bool) -> str:
        return "M" + "L".join(" ".join(self.at(p)) for p in points) + ("Z" if closed else "")

    def drawn(self, item: Item) -> str:
        match item:
            case Text():
                return self.words(item)
            case Fill(points):
                return f'<path class="fill" d="{self.row(points, True)}"/>'
            case Line(a, b):
                (x1, y1), (x2, y2) = self.at(a), self.at(b)
                shape = f'line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"'
            case Circle(middle, r):
                x, y = self.at(middle)
                shape = f'circle cx="{x}" cy="{y}" r="{_n(r)}"'
            case Arc(middle, r, start, end):
                a = " ".join(self.at(round_point(middle, r, start)))
                b = " ".join(self.at(round_point(middle, r, end)))
                shape = f'path d="M{a}A{_n(r)} {_n(r)} 0 {int(end - start > 180)} 0 {b}"'
            case Path(points, _, closed):
                shape = f'path d="{self.row(points, closed)}"'
        dashes = dashes_of(item)
        if dashes is None:
            return f"<{shape}/>"
        pattern, start = " ".join(map(_n, dashes[0])), _n(dashes[1])
        return f'<{shape} stroke-dasharray="{pattern}" stroke-dashoffset="{start}"/>'

    def words(self, item: Text) -> str:
        x, y = self.at(item.at)
        looks = f' transform="rotate({_n(-item.turn)} {x} {y})"' if item.turn else ""
        looks += ' font-weight="700"' if item.bold else ""
        looks += ' opacity="0.45"' if item.grey else ""
        if len(item.words) > 1:
            looks += f' textLength="{_n(item.width)}" lengthAdjust="spacingAndGlyphs"'
        return (
            f'<text x="{x}" y="{y}" font-size="{_n(item.size)}"{looks}>{escape(item.words)}</text>'
        )


def write_svg(sheet: Sheet, file: File) -> None:
    writer = _Writer(sheet)
    size = f"{_n(sheet.width)} {_n(sheet.height)}"
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size}" '
        f'width="{_n(sheet.width)}mm" height="{_n(sheet.height)}mm" role="img" fill="none" '
        'stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" '
        'font-family="Helvetica, Arial, sans-serif">',
        f"<title>{escape(sheet.title)}</title>",
    ]
    for layer in Layer:
        items = [item for item in sheet.items if item.layer is layer]
        if not items:
            continue
        looks = f'stroke-width="{_n(sheet.line_width(layer))}"'
        if layer is Layer.TEXT:
            looks = 'fill="currentColor" stroke="none"'
        parts.append(f'<g data-layer="{layer.value}" {looks}>')
        parts += [
            writer.drawn(item).replace('class="fill"', 'fill="currentColor" stroke="none"')
            for item in items
        ]
        parts.append("</g>")
    file.write_text("\n".join([*parts, "</svg>"]) + "\n", encoding="utf-8")
