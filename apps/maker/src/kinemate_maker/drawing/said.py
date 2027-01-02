"""Looks over a finished drawing: is every size of a hole, a bore and a round wall said on its views?

It reads the words that stand on the views, not what the program meant to write. The table of
reasons does not count: a size there has no place on the part.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any

from .features import Snap, drilled_by, planned_holes
from .seams import tube_rounds
from .sheet import Text
from .sketch import Sketch
from .solid import Solid

NUMBER = re.compile(r"(?<![\d.])\d+(?:\.\d+)?(?![\d.])")


def unsaid(
    part: dict[str, Any], solid: Solid, sketches: Iterable[Sketch], notes: Iterable[str]
) -> list[str]:
    """The sizes nobody can read from the views, such as "ø16 H7"."""
    texts = [
        item.words
        for sketch in sketches
        for drawn in sketch.board.drawn
        for item in drawn.items
        if isinstance(item, Text)
    ]
    words = " ".join([*texts, *notes])
    numbers = {float(number) for number in NUMBER.findall(words)}

    def says(d: float) -> bool:
        return any(abs(number - d) < 0.006 for number in numbers)

    found = []
    for port in part["ports"]:
        hole, fit = port["hole"], port["fit"]
        if hole and not (hole["thread"] in words if hole["thread"] else says(hole["d"])):
            found.append(hole["thread"] or f"ø{hole['d']:g}")
        if hole and hole["head"] and not says(hole["head"]["d"]):
            found.append(f"ø{hole['head']['d']:g}")
        if fit and not re.search(rf"(?<![\d.]){fit['d']:g} ?{fit['zone']}\b", words):
            found.append(f"ø{fit['d']:g} {fit['zone']}")
    snap, holes = Snap(part), planned_holes(part["ports"])
    bought = tube_rounds(part)
    for one in solid.rounds:
        d = snap(2 * one.r)
        if any(abs(one.r - r) < 0.02 for r in bought):
            continue
        if not (says(d) or says(d / 2) or drilled_by(one, holes)):
            found.append(f"ø{d:g}")
    return list(dict.fromkeys(found))
