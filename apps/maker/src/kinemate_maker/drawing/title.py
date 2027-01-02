"""The fixed parts of a sheet: its frame, the title block, the notes, and the table that says why
each tolerance is there."""

from __future__ import annotations

import itertools
from dataclasses import dataclass
from typing import Any

from .features import Features
from .sheet import Box, Item, Layer, Line, Path, Sheet, placed
from .signs import FRAME, control_sign, first_angle, roughness, rows
from .words import SMALL, Sign, number, safe, text, text_width, write

ROUGH = 3.2
"""The general roughness in µm, for every face without a mark of its own."""


@dataclass
class Sizes:
    name: str
    width: float
    height: float
    block: float
    """How wide the title block is."""


SHEETS = (
    Sizes("A4", 297, 210, 160),
    Sizes("A4", 210, 297, 180),
    Sizes("A3", 420, 297, 180),
    Sizes("A3", 297, 420, 180),
    Sizes("A2", 594, 420, 180),
)
BLOCK = 37.0


def inside(size: Sizes) -> Box:
    """The room inside the frame. The left edge is wider, for a folder's holes (ISO 5457)."""
    return 20, 10, size.width - 10, size.height - 10


def mass_words(part: dict[str, Any], volume: float) -> str:
    """The mass from the volume, said as "about": the density is a rule, not a certificate."""
    density = part.get("density")
    kg = part["mass"] or (volume * density / 1e6 if density else None)
    if kg is None:
        return "unknown" if part["material"] else "\u2013"
    if kg < 0.1:
        return f"about {kg * 1000:.0f} g" if kg >= 0.001 else "under 1 g"
    return f"about {number(round(kg, 2 if kg < 10 else 1 if kg < 100 else 0))} kg"


def scale_words(scale: float) -> str:
    return f"{number(scale)}:1" if scale >= 1 else f"1:{number(round(1 / scale, 2))}"


def draw_frame(sheet: Sheet, size: Sizes) -> None:
    left, low, right, top = inside(size)
    corners = ((left, low), (right, low), (right, top), (left, top))
    sheet.items.append(Path(corners, Layer.FRAME, True))
    band = 5.0
    outer = (left - band, low - band, right + band, top + band)
    a, b, c, d = outer
    sheet.items.append(Path(((a, b), (c, b), (c, d), (a, d)), Layer.THIN, True))
    middle = (size.width / 2, size.height / 2)
    # Letters and numbers in the border, 50 mm each from the middle out, to say where a thing is.
    for way, (start, end) in enumerate(((left, right), (low, top))):
        marks = [start, end]
        for k in range(-6, 7):
            place = middle[way] + 50 * k
            if start + 4 < place < end - 4:
                marks.append(place)
                for edge in ((b, low), (top, d)) if way == 0 else ((a, left), (right, c)):
                    at = [(place, y) for y in edge] if way == 0 else [(x, place) for x in edge]
                    layer = Layer.FRAME if k == 0 else Layer.THIN
                    sheet.items.append(Line(at[0], at[1], layer))
        marks.sort()
        names = "ABCDEFGHJKLMNP"
        for k, (p, q) in enumerate(itertools.pairwise(marks)):
            name = str(k + 1) if way == 0 else names[len(marks) - 2 - k]
            for edge in ((b, low), (top, d)) if way == 0 else ((a, left), (right, c)):
                x, y = ((p + q) / 2, sum(edge) / 2) if way == 0 else (sum(edge) / 2, (p + q) / 2)
                sheet.items += write([name], x, y - 0.9, 2.5, "middle")


def _fit(words: str, size: float, room: float, bold: bool = False) -> float:
    """The font size that lets the words fit the room they have."""
    return min(size, size * room / max(text_width(safe(words), size, bold), 1e-6))


def draw_block(
    sheet: Sheet,
    size: Sizes,
    scale: float,
    part: dict[str, Any],
    machine: dict[str, Any],
    volume: float,
    date: str,
) -> Box:
    """The title block, bottom right. Gives back the room it takes."""
    _, low, right, _ = inside(size)
    wide = size.block
    left = right - wide
    items = sheet.items
    levels = (low, low + 10, low + 25, low + BLOCK)
    items.append(
        Path(((left, low), (right, low), (right, levels[3]), (left, levels[3])), Layer.FRAME, True)
    )
    for y in levels[1:3]:
        items.append(Line((left, y), (right, y), Layer.THIN))

    def cells(row: int, parts: tuple[tuple[float, str, str], ...]) -> None:
        x = left
        foot, top = levels[row], levels[row + 1]
        for share, label, words in parts:
            room = share * wide
            if x > left:
                items.append(Line((x, foot), (x, top), Layer.THIN))
            if label:
                items.append(text(label, x + 1.5, top - 2.9, 2.1))
            if words:
                fit = _fit(words, 3.4, room - 3)
                items.append(text(words, x + 1.5, foot + 2.0, fit))
            x += room

    cells(
        2,
        (
            (0.31, "Material", part["material"] or "\u2013"),
            (0.21, "Mass", mass_words(part, volume)),
            (0.25, "General tolerances", machine["tolerances"]),
            (0.23, "First angle", ""),
        ),
    )
    items.extend(first_angle(right - 0.085 * wide, (levels[2] + levels[3]) / 2, 6.5))
    cells(1, ((0.72, "Part", ""), (0.28, "Status", "")))
    name = part["name"]
    items.append(
        text(name, left + 1.5, levels[1] + 3.6, _fit(name, 6.2, 0.72 * wide - 4, True), bold=True)
    )
    items.append(text("DRAFT", right - 0.28 * wide + 1.5, levels[1] + 3.6, 6.2, bold=True))
    cells(
        0,
        (
            (0.31, "Machine", machine["name"]),
            (0.11, "Scale", scale_words(scale)),
            (0.1, "Sheet", size.name),
            (0.2, "Date", date),
            (0.28, "", "Made with Kinemate"),
        ),
    )
    return left, low, right, levels[3]


def draw_notes(
    sheet: Sheet, block: Box, notes: list[str], others: bool, rough: float | None = ROUGH
) -> Box:
    """The line over the title block: the general notes, and the roughness of all other faces when it is known."""
    left, _, right, top = block
    if rough is not None:
        words = f"Ra {number(rough)}"
        hook = 8 if others else 0
        x = right - 9 - text_width(words, 3.5) - hook
        sheet.items += roughness(rough, x, top + 2).items
        if others:
            # The bare sign in brackets stands for the finer marks that are on the faces themselves.
            at = right - 9.3
            sheet.items += [text("(", at, top + 3.2, 5), text(")", at + 7, top + 3.2, 5)]
            sheet.items += roughness(None, at + 3.6, top + 2.4, 2.4).items
    for k, note in enumerate(reversed(notes)):
        sheet.items.append(text(note, left + 1.5, top + 3 + 4.6 * k, 3.1))
    return left, top, right, top + max(11.5, 4 + 4.6 * len(notes))


def draw_word_draft(sheet: Sheet, size: Sizes) -> Box:
    """DRAFT, big and grey in the top right corner: seen at once, and never over the part."""
    _, _, right, top = inside(size)
    big = 10.0
    wide = text_width("DRAFT", big, True)
    x, y = right - wide - 5, top - 12
    sheet.items.append(text("DRAFT", x, y, big, bold=True, grey=True))
    small = "Not released for making"
    fit = _fit(small, 3, wide)
    sheet.items.append(text(small, x, y - 4, fit, grey=True))
    return x, y - 5, right, top


def _wrapped(words: str, room: float, size: float) -> list[str]:
    lines = [""]
    for word in safe(words).split():
        longer = f"{lines[-1]} {word}".strip()
        if text_width(longer, size) <= room or not lines[-1]:
            lines[-1] = longer
        else:
            lines.append(word)
    return lines


def _mark(kind: str, entry: dict[str, Any], x: float, y: float) -> list[Item]:
    """A small copy of the mark itself, so the eye finds it on the sheet."""
    size = SMALL
    if kind == "datum":
        box = [(x, y - 0.9), (x + 3.4, y - 0.9), (x + 3.4, y + 2.5), (x, y + 2.5), (x, y - 0.9)]
        return [*write([entry["letter"]], x + 1.7, y, size, "middle"), *rows(box)]
    if kind == "ra":
        return write([f"Ra {number(entry['um'])}"], x, y, size)
    if kind == "fit":
        sign = [] if entry.get("wide") else [Sign.DIAMETER]
        return write([*sign, f"{number(entry['d'])} {entry['zone']}"], x, y, size)
    small = 3.4 / FRAME
    sign = placed(control_sign(entry["kind"], 0, 0), x - 0.2, y - 0.8, small)
    return [*sign, *write([" ".join([number(entry["tol"]), *entry["to"]])], x + 4.2, y, size)]


def draw_reasons(sheet: Sheet, size: Sizes, features: Features, block: Box) -> Box | None:
    """The table of reasons at the bottom left, or over the title block on an upright sheet."""
    if not features.reasons:
        return None
    left, low, _, _ = inside(size)
    room = block[0] - left
    wide, foot = (min(room - 4, 118), low) if room > 70 else (min(block[2] - left, 118), block[3])
    first = 21.0
    lines = [
        (kind, entry, _wrapped(entry["why"], wide - first - 3, SMALL))
        for kind, entry in features.reasons
    ]
    step, pad = 3.5, 1.5
    high = sum(len(words) * step + pad for _, _, words in lines) + 7
    top = foot + high
    items = sheet.items
    items.append(text("Why these tolerances", left + 2, top - 4.4, 2.9, bold=True))
    y = top - 6.2
    for kind, entry, words in lines:
        items.append(Line((left, y), (left + wide, y), Layer.THIN))
        base = y - 3.3
        items += _mark(kind, entry, left + 2, base)
        for k, line in enumerate(words):
            items.append(text(line, left + first, base - k * step, SMALL))
        y -= len(words) * step + pad
    items.append(Line((left, top), (left + wide, top), Layer.THIN))
    items.append(Line((left + wide, foot), (left + wide, top), Layer.THIN))
    if foot > low:
        items.append(Line((left, foot), (left + wide, foot), Layer.THIN))
    return left, foot, left + wide, top
