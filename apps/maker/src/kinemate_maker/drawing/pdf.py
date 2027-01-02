"""Writes the sheet as a PDF, by hand: one page of lines, curves and words in standard fonts.

A PDF that only names Helvetica needs no font inside, so the file stays small and every line in it
is a real line at any zoom.
"""

from __future__ import annotations

import math
import zlib
from pathlib import Path as File

from .sheet import (
    Arc,
    Circle,
    Fill,
    Item,
    Line,
    Path,
    Point,
    Sheet,
    Text,
    dashes_of,
    round_point,
)

POINTS = 72 / 25.4


def _n(value: float) -> str:
    words = f"{value:.4f}".rstrip("0").rstrip(".")
    return "0" if words == "-0" else words


def _at(point: Point) -> str:
    return f"{_n(point[0])} {_n(point[1])}"


def _arc(middle: Point, r: float, start: float, end: float) -> str:
    """A piece of a circle as Bézier curves, at most a quarter each: then no eye sees the error."""
    parts = max(1, math.ceil((end - start) / 90 - 1e-9))
    step = (end - start) / parts
    pull = 4 / 3 * math.tan(math.radians(step) / 4) * r
    path = [f"{_at(round_point(middle, r, start))} m"]
    for k in range(parts):
        a, b = start + k * step, start + (k + 1) * step
        p, q = round_point(middle, r, a), round_point(middle, r, b)
        one = round_point(p, pull, a + 90)
        two = round_point(q, pull, b - 90)
        path.append(f"{_at(one)} {_at(two)} {_at(q)} c")
    return " ".join(path)


def _words(item: Text) -> str:
    raw = item.words.encode("cp1252", "replace")
    safe = raw.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")
    letters = "".join(chr(b) if b < 128 else f"\\{b:03o}" for b in safe)
    cos, sin = math.cos(math.radians(item.turn)), math.sin(math.radians(item.turn))
    place = f"{_n(cos)} {_n(sin)} {_n(-sin)} {_n(cos)} {_at(item.at)}"
    font, grey = "F2" if item.bold else "F1", "0.55" if item.grey else "0"
    return f"{grey} g BT /{font} {_n(item.size)} Tf {place} Tm ({letters}) Tj ET"


def _drawn(item: Item, sheet: Sheet) -> str:
    match item:
        case Text():
            return _words(item)
        case Fill(points):
            row = " ".join(f"{_at(p)} {'l' if k else 'm'}" for k, p in enumerate(points))
            return f"0 g {row} h f"
        case Line(a, b):
            path = f"{_at(a)} m {_at(b)} l S"
        case Circle(middle, r):
            path = f"{_arc(middle, r, 0, 360)} h S"
        case Arc(middle, r, start, end):
            path = f"{_arc(middle, r, start, end)} S"
        case Path(points, _, closed):
            row = " ".join(f"{_at(p)} {'l' if k else 'm'}" for k, p in enumerate(points))
            path = f"{row} {'h ' if closed else ''}S"
    dashes = dashes_of(item)
    pattern = "[] 0 d" if dashes is None else f"[{' '.join(map(_n, dashes[0]))}] {_n(dashes[1])} d"
    return f"{_n(sheet.line_width(item.layer))} w {pattern} {path}"


def write_pdf(sheet: Sheet, file: File) -> None:
    page = "\n".join(
        [f"q {_n(POINTS)} 0 0 {_n(POINTS)} 0 0 cm 1 j 1 J 0 G"]
        + [_drawn(item, sheet) for item in sheet.items]
        + ["Q"]
    )
    stream = zlib.compress(page.encode("latin-1"))
    size = f"[0 0 {_n(sheet.width * POINTS)} {_n(sheet.height * POINTS)}]"
    title = (b"\xfe\xff" + sheet.title.encode("utf-16-be")).hex()
    font = "/Type /Font /Subtype /Type1 /Encoding /WinAnsiEncoding"
    bodies = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            f"<< /Type /Page /Parent 2 0 R /MediaBox {size} /Contents 4 0 R "
            "/Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>"
        ).encode(),
        f"<< /Length {len(stream)} /Filter /FlateDecode >>\nstream\n".encode()
        + stream
        + b"\nendstream",
        f"<< {font} /BaseFont /Helvetica >>".encode(),
        f"<< {font} /BaseFont /Helvetica-Bold >>".encode(),
        f"<< /Title <{title}> /Producer (Kinemate) >>".encode(),
    ]
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    places = []
    for k, body in enumerate(bodies, 1):
        places.append(len(out))
        out += f"{k} 0 obj\n".encode() + body + b"\nendobj\n"
    table = len(out)
    out += f"xref\n0 {len(bodies) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{place:010d} 00000 n \n".encode() for place in places)
    ends = f"<< /Size {len(bodies) + 1} /Root 1 0 R /Info {len(bodies)} 0 R >>"
    out += f"trailer\n{ends}\nstartxref\n{table}\n%%EOF\n".encode()
    file.write_bytes(bytes(out))
