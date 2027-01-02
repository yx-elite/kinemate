"""Writes the sheet as a DWG, with a small program of its own (`apps/dwg`), and trusts none of it.

The program turns our DXF into a DWG, opens that file again and says what is in it. Every thing on
the sheet must be there, in its place, on its layer, or there is no DWG.
"""

from __future__ import annotations

import json
import math
import os
import subprocess
from collections.abc import Iterator
from itertools import zip_longest
from pathlib import Path as File
from typing import Any

from .dxf import COLOURS, LINE_TYPES, dashes
from .sheet import CAP, DASHES, Arc, Circle, Fill, Item, Layer, Line, Path, Sheet, Text, dashes_of

Row = dict[str, Any]
CLOSE = 1e-6
"""mm on the paper, and radians."""


def program() -> File | None:
    """The program, or None where nobody has built it."""
    named = os.environ.get("KINEMATE_DWG")
    if named:
        return File(named)
    end = File("apps", "dwg", "target", "release", "kinemate-dwg")
    tries = (up / end.with_suffix(tail) for up in File(__file__).parents for tail in ("", ".exe"))
    return next((file for file in tries if file.is_file()), None)


def _numbers(item: Item) -> tuple[str, list[float]]:
    match item:
        case Line(a, b):
            return "line", [*a, *b]
        case Circle(middle, r):
            return "circle", [*middle, r]
        case Arc(middle, r, start, end):
            return "arc", [*middle, r, math.radians(start), math.radians(end)]
        case Path(points, _, closed):
            return "path", [float(closed), *(x for point in points for x in point)]
        case Fill(points):
            four = points if len(points) == 4 else (*points, points[-1])
            return "fill", [x for k in (0, 1, 3, 2) for x in four[k]]
        case Text():
            return "text", [*item.at, item.size * CAP, math.radians(item.turn)]


def _wrong(item: Item | None, row: Row | None) -> str | None:
    """What is not the same between a thing on the sheet and the thing in the file."""
    if item is None or row is None:
        return "one of them has more things"
    kind, numbers = _numbers(item)
    if row["kind"] != kind:
        return f"a {kind} became a {row['kind']}"
    if row["layer"] != item.layer.value:
        return f"a {kind} is on the layer {row['layer']}, not {item.layer.value}"
    same = len(numbers) == len(row["numbers"])
    turns = 3 if kind == "arc" else len(numbers)
    for k, (a, b) in enumerate(zip(numbers, row["numbers"], strict=False)):
        off = abs(math.remainder(a - b, math.tau)) if k >= turns else abs(a - b)
        same = same and off <= CLOSE
    if not same:
        return f"a {kind} moved: {numbers[:6]} became {row['numbers'][:6]}"
    if isinstance(item, Text):
        if row["words"] != item.words:
            return f"the words {item.words!r} became {row['words']!r}"
        if row["style"] != ("KINEMATE_BOLD" if item.bold else "KINEMATE"):
            return f"the words {item.words!r} have the style {row['style']}"
        if (row["colour"] == 8) != item.grey:
            return f"the words {item.words!r} have the colour {row['colour']}"
    elif item.layer in DASHES:
        whole = row["linetype"].upper() == "CONTINUOUS"
        if whole != (dashes_of(item) is None):
            return f"a {kind} on {item.layer.value} has the line type {row['linetype']!r}"
    return None


def _faults(sheet: Sheet, rows: list[Row]) -> Iterator[str]:
    layers = {row["layer"]: row for row in rows if row["kind"] == "layer"}
    patterns = {row["linetype"]: row["dashes"] for row in rows if row["kind"] == "linetype"}
    for layer in Layer:
        row = layers.get(layer.value, {"linetype": "", "colour": None, "width": None})
        looks = row["linetype"].upper(), row["colour"], row["width"]
        width = round(sheet.line_width(layer) * 100)
        want = LINE_TYPES.get(layer, "CONTINUOUS"), COLOURS.get(layer, 7), width
        if looks != want:
            yield f"the layer {layer.value} looks like {looks}, not {want}"
    for layer, name in LINE_TYPES.items():
        if [round(d, 6) for d in patterns.get(name, [])] != dashes(layer):
            yield f"the line type {name} has the dashes {patterns.get(name)}"
    things = [row for row in rows if row["kind"] not in ("layer", "linetype", "style")]
    for item, row in zip_longest(sheet.items, things):
        wrong = _wrong(item, row)
        if wrong:
            yield wrong


def write_dwg(sheet: Sheet, dxf: File, file: File) -> str | None:
    """Writes the DWG from the sheet's own DXF. Says why there is none, or None when it is good."""
    file.unlink(missing_ok=True)
    found = program()
    if found is None:
        return "The program that writes DWG is not built here."
    work = file.with_suffix(".part")
    try:
        ran = subprocess.run(
            [str(found), str(dxf), str(work)],
            capture_output=True,
            encoding="utf-8",
            timeout=60,
            check=False,
        )
        if ran.returncode != 0:
            return f"No DWG was written: {ran.stderr.strip()[-300:]}"
        wrong = next(_faults(sheet, [json.loads(row) for row in ran.stdout.splitlines()]), None)
        if wrong:
            return f"The DWG is not the same as the drawing: {wrong}."
        work.replace(file)
        return None
    except (OSError, subprocess.TimeoutExpired) as error:
        return f"No DWG was written: {error}"
    finally:
        work.unlink(missing_ok=True)
