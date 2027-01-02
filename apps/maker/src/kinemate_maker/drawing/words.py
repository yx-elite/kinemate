"""Words with drawing signs in them, such as "4x ø6.6 ⌴ ø11 ↧6.5".

The signs are our own strokes, never letters of a font: a PDF reader, a CAD program and a web page
each have another font, and most of them lack the signs of a drawing.
"""

from __future__ import annotations

import itertools
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum
from functools import lru_cache

from .sheet import CAP, Box, Circle, Fill, Item, Layer, Line, Text


class Sign(StrEnum):
    DIAMETER = "ø"
    COUNTERBORE = "⌴"
    COUNTERSINK = "⌵"
    DEPTH = "↧"


@dataclass(frozen=True)
class Limits:
    """Two deviations, small, one over the other."""

    upper: str
    lower: str


Run = str | Sign | Limits
Words = Sequence[Run]

SIZE = 3.5
"""The font size of a dimension in mm: capitals 2.5 mm high, the usual height on A4 and A3."""
SMALL = 2.5
LIMITS = 0.66
"""The size of a deviation beside its dimension."""

# The widths of Helvetica and Helvetica Bold in thousandths of the font size, from the space on.
# They are Adobe's published numbers. A PDF names the font only, so we must know them ourselves.
_PLAIN = [
    *(278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278),
    *(556,) * 10,
    *(278, 278, 584, 584, 584, 556, 1015),
    *(667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833),
    *(722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611),
    *(278, 278, 278, 469, 556, 333),
    *(556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833),
    *(556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500),
    *(334, 260, 334, 584),
]
_BOLD = [
    *(278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278),
    *(556,) * 10,
    *(333, 333, 584, 584, 584, 611, 975),
    *(722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833),
    *(722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611),
    *(333, 278, 333, 584, 556, 333),
    *(556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889),
    *(611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500),
    *(389, 280, 389, 584),
]
_LETTERS = "°±\u00d7\u2013—·µ²³\u2019\u2018“”…•øØßæÆ€"
_LETTER_WIDTHS = (400, 584, 584, 556, 1000, 278, 556, 333, 333, 222, 222, 333, 333, 1000, 350)
_LETTER_WIDTHS += (611, 778, 611, 889, 1000, 556)
_OTHERS = dict(zip(_LETTERS, _LETTER_WIDTHS, strict=True))
_PLAIN_WORDS = {
    "≤": "<=",
    "≥": ">=",
    "→": "->",
    "\u2212": "\u2013",
    "η": "eta",
    "\n": " ",
    "\t": " ",
}


@lru_cache(maxsize=4096)
def safe(words: str) -> str:
    """The words with only letters the standard fonts of a PDF have (Windows-1252)."""
    for letter, instead in _PLAIN_WORDS.items():
        words = words.replace(letter, instead)
    return words.encode("cp1252", "replace").decode("cp1252")


@lru_cache(maxsize=4096)
def text_width(words: str, size: float, bold: bool = False) -> float:
    table = _BOLD if bold else _PLAIN
    total = 0
    for letter in words:
        base = unicodedata.normalize("NFD", letter)[0]
        if letter in _OTHERS:
            total += _OTHERS[letter]
        elif 32 <= ord(base) < 127:
            total += table[ord(base) - 32]
        else:
            total += 556
    return total * size / 1000


def text(
    words: str, x: float, y: float, size: float, *, bold: bool = False, grey: bool = False
) -> Text:
    words = safe(words)
    return Text((x, y), words, size, text_width(words, size, bold), bold=bold, grey=grey)


def number(value: float) -> str:
    """A number as a drawing writes it: no trailing zeros, and at most three places."""
    words = f"{round(value, 3):.3f}".rstrip("0").rstrip(".")
    return "0" if words in ("-0", "") else words


def deviation(value: float) -> str:
    return "0" if abs(value) < 5e-7 else ("+" if value > 0 else "\u2013") + number(abs(value))


def limits(upper: float, lower: float) -> Limits:
    """Both deviations with the same number of places, as ISO 129 wants. A zero stays a bare 0."""
    words = [deviation(upper), deviation(lower)]
    places = max(len(one.partition(".")[2]) for one in words)
    even = [
        f"{one[0]}{abs(value):.{places}f}" if one != "0" else one
        for one, value in zip(words, (upper, lower), strict=True)
    ]
    return Limits(*even)


def run_width(run: Run, size: float) -> float:
    cap = CAP * size
    match run:
        case Sign.DIAMETER:
            return 1.1 * cap
        case Sign.COUNTERBORE | Sign.COUNTERSINK:
            return 1.6 * cap
        case Sign.DEPTH:
            return 1.15 * cap
        case Limits(upper, lower):
            widest = max(text_width(upper, size * LIMITS), text_width(lower, size * LIMITS))
            return widest + 0.25 * size
    return text_width(safe(run), size)


def words_width(words: Words, size: float = SIZE) -> float:
    return sum(run_width(run, size) for run in words)


def _sign(sign: Sign, x: float, y: float, cap: float) -> list[Item]:
    layer = Layer.SYMBOL

    def at(dx: float, dy: float) -> tuple[float, float]:
        return x + dx * cap, y + dy * cap

    if sign is Sign.DIAMETER:
        ring = Circle(at(0.5, 0.5), 0.36 * cap, layer)
        return [ring, Line(at(0.18, -0.04), at(0.82, 1.04), layer)]
    if sign is Sign.COUNTERBORE:
        corners = [at(0.15, 0.72), at(0.15, 0.1), at(1.35, 0.1), at(1.35, 0.72)]
        return [Line(a, b, layer) for a, b in itertools.pairwise(corners)]
    if sign is Sign.COUNTERSINK:
        corners = [at(0.15, 0.7), at(0.75, 0.1), at(1.35, 0.7)]
        return [Line(a, b, layer) for a, b in itertools.pairwise(corners)]
    return [
        Line(at(0.08, 1), at(0.92, 1), layer),
        Line(at(0.5, 1), at(0.5, 0.3), layer),
        Fill((at(0.5, 0), at(0.26, 0.5), at(0.74, 0.5)), layer),
    ]


def write(words: Words, x: float, y: float, size: float = SIZE, anchor: str = "left") -> list[Item]:
    """The words as items, standing on the line `y`, with `x` at their left, middle or right."""
    whole = words_width(words, size)
    x -= {"left": 0.0, "middle": whole / 2, "right": whole}[anchor]
    items: list[Item] = []
    for run in words:
        if isinstance(run, Sign):
            items += _sign(run, x, y, CAP * size)
        elif isinstance(run, Limits):
            small = size * LIMITS
            left = x + 0.18 * size
            items.append(text(run.upper, left, y + 0.44 * size, small))
            items.append(text(run.lower, left, y - 0.28 * size, small))
        elif run.strip():
            # A web page drops a space at either end of a word, so the words start where they show.
            bare = run.lstrip()
            left = x + text_width(run[: len(run) - len(bare)], size)
            items.append(text(bare.rstrip(), left, y, size))
        x += run_width(run, size)
    return items


def words_box(words: Words, x: float, y: float, size: float = SIZE, anchor: str = "left") -> Box:
    whole = words_width(words, size)
    x -= {"left": 0.0, "middle": whole / 2, "right": whole}[anchor]
    stacked = any(isinstance(run, Limits) for run in words)
    if stacked:
        return x, y - 0.28 * size, x + whole, y + (0.44 + CAP * LIMITS) * size
    return x, y, x + whole, y + CAP * size
