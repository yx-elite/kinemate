"""The drawings of a whole machine, each made only when something on it changed, and packed in one file."""

from __future__ import annotations

import hashlib
import json
from concurrent.futures import ProcessPoolExecutor
from functools import cache
from multiprocessing import get_context
from pathlib import Path
from typing import Any
from zipfile import ZIP_DEFLATED, ZipFile

from .drawing import draw_part
from .drawing.dwg import program
from .remembered import recalled
from .shapes import plain, read, volume

Json = dict[str, Any]


@cache
def _program() -> bytes:
    """A mark of the drawing program itself: a newer one draws every sheet again."""
    files = sorted((Path(__file__).parent / "drawing").glob("*.py"))
    return hashlib.sha256(b"".join(file.read_bytes() for file in files)).digest()


def _drawn(one: Json, machine: Json) -> Json:
    """One part's drawing. What it shows is the shape and every word of the plan about the part: the same ones, the same drawing."""
    part, out, body = one["part"], Path(one["out"]), plain(Path(one["folder"]))
    asked = json.dumps([part, machine], sort_keys=True).encode()
    key, known = (
        hashlib.sha256(_program() + body.read_bytes() + asked).hexdigest(),
        out / "drawing.json",
    )
    was = recalled(known)
    if was.get("key") != key or (was.get("no_dwg", "never tried") and program()):
        real = Path(one["folder"]) / "body.bin"
        weighs = None if real == body else volume(read(str(real)))
        was = {"key": key, **draw_part(part, read(str(body)), machine, out, weighs)}
        known.write_text(json.dumps(was), "utf-8")
    return was


def draw_all(request: Json) -> Json:
    """The drawings of some made parts, three at a time, and a package with all of them. One that can't be drawn stops no other."""
    drawings, faults = {}, {}
    with ProcessPoolExecutor(3, get_context("spawn")) as draw:
        works = [(one, draw.submit(_drawn, one, request["machine"])) for one in request["parts"]]
        for one, work in works:
            try:
                drawings[one["part"]["id"]] = work.result()
            except Exception as error:
                faults[one["part"]["id"]] = f"{type(error).__name__}: {error}"
    with ZipFile(request["package"], "w", ZIP_DEFLATED) as package:
        for one in request["parts"]:
            if one["part"]["id"] in drawings:
                for kind in ("pdf", "dxf", "dwg"):
                    file = Path(one["out"]) / f"drawing.{kind}"
                    if file.exists():
                        package.write(file, f"{one['title']}.{kind}")
    return {"drawings": drawings, "faults": faults}
