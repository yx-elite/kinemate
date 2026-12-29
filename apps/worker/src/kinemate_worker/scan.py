"""The parts tree in seconds: a quick read of the STEP text that keeps only the records that make
the tree, without OpenCascade.

A STEP file is a list of records, such as `#12=PRODUCT('Leg 870','Leg 870','',(#8));`. The tree
needs these kinds:

- PRODUCT: a part or sub-assembly design, with its name.
- PRODUCT_DEFINITION_FORMATION and PRODUCT_DEFINITION: link a definition to its product.
- NEXT_ASSEMBLY_USAGE_OCCURRENCE: places one copy of a definition inside another, with the
  copy's own name, such as "Leg 870:3".
- PRODUCT_DEFINITION_SHAPE: says a definition has a shape. OpenCascade leaves out a definition
  that sits in nothing, places nothing and has no shape, such as a linked drawing.

The file is read in 16 MB pieces, so a 2 GB file never sits in memory. Names follow OpenCascade's
rules exactly, so a part has the same path here as after the full read (see `TreePaths`), and
letters outside plain English are read by the same rule (see `text_page`).
"""

from __future__ import annotations

import codecs
import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import cached_property
from pathlib import Path
from typing import Any

from .messages import JobError, say, write_json
from .tree_paths import UNNAMED, TreePaths

PIECE = 16 << 20
# The longest record the scan expects. A record that doesn't parse this close to the end of a
# piece may just be cut in two, so it is tried again with the next piece.
LONGEST_RECORD = 1 << 20
# Enough text before a record's name to hold its number, such as "#12345678=".
TAIL = 256
STEP_START = b"ISO-10303-21;"
# Some programs put a UTF-8 byte order mark or blank lines before it. The helper's import has the
# same rule, and looks at as much of the start (`copyChecked` in packages/workspace).
BOM = codecs.BOM_UTF8
BLANK = b" \t\r\n"
HEADER_BYTES = 64 << 10
# How a file's raw letters are read: as UTF-8, or the way old design programs wrote them, one byte
# per letter in Windows Western (CP1252).
UTF8 = "utf-8"
OLD_LETTERS = "cp1252"

_KINDS = {
    b"PRODUCT": "product",
    b"PRODUCT_DEFINITION_FORMATION": "formation",
    b"PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE": "formation",
    b"PRODUCT_DEFINITION": "definition",
    b"PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS": "definition",
    b"NEXT_ASSEMBLY_USAGE_OCCURRENCE": "usage",
    b"PRODUCT_DEFINITION_SHAPE": "shape",
}
# Longest names first, so a short name never matches the start of a longer one.
_NAMES = b"|".join(sorted(_KINDS, key=len, reverse=True))
_RECORD = re.compile(rb"=\s*(" + _NAMES + rb")\s*\(")
_ID_BEFORE = re.compile(rb"#(\d+)\s*$")

# One value inside a record: a string, a reference, unset, an enum, a number, or a list of those.
# Commas between the values of a list are required: with them optional, "#1234" also reads as
# "#12" and "34", so a list that never closes took minutes to give up on.
_SIMPLE = rb"'(?:[^']|'')*'|#\d+|\$|\*|\.[A-Za-z0-9_]+\.|[-+0-9.Ee]+"
_LIST = rb"\(\s*(?:(?:" + _SIMPLE + rb")(?:\s*,\s*(?:" + _SIMPLE + rb"))*)?\s*\)"
_VALUE = rb"(?:" + _SIMPLE + rb"|" + _LIST + rb")"
_VALUE_RE = re.compile(_VALUE)
_ARGUMENTS = re.compile(rb"\(\s*(" + _VALUE + rb"(?:\s*,\s*" + _VALUE + rb")*)\s*\)\s*;")

# The escapes inside a STEP string (ISO 10303-21): a doubled quote or backslash, a code page
# letter, wide letters as hex, and new lines and tabs.
_ESCAPE = re.compile(
    r"''|\\\\|\\X2\\((?:[0-9A-Fa-f]{4})*)\\X0\\|\\X4\\((?:[0-9A-Fa-f]{8})*)\\X0\\"
    r"|\\X\\([0-9A-Fa-f]{2})|\\S\\(.)|\\P([A-I])\\|\\N\\|\\T\\",
    re.DOTALL,
)


def scan_job(request: dict[str, Any]) -> None:
    """The "scan" job: writes tree.json to `request["out"]`."""
    say({"type": "step", "step": "scan"})
    nodes = scan(Path(request["step"]))
    tree = {
        "format": 1,
        "sha256": request["sha256"],
        "recipe": request["recipe"],
        "scannedAt": datetime.now(UTC).isoformat(),
        "nodes": nodes,
    }
    write_json(Path(request["out"]), tree)


def check_step(head: bytes) -> None:
    """Fails with NOT_STEP unless `head`, the start of a file, starts as every STEP file does."""
    if not head[:HEADER_BYTES].removeprefix(BOM).lstrip(BLANK).startswith(STEP_START):
        raise JobError("NOT_STEP")


@dataclass(frozen=True)
class Usage:
    """One placed copy: its record number and name, the definition it sits in, and its own."""

    number: int
    name: str
    relating: int
    related: int


@dataclass
class Records:
    """The records the tree needs, each by its number."""

    # Product: its name.
    products: dict[int, str]
    # Formation: its product.
    formations: dict[int, int]
    # Definition: its formation, in file order.
    definitions: dict[int, int]
    # Each placed copy, in file order.
    usages: list[Usage]
    # Each definition, or placed copy, that has a shape.
    shaped: set[int]

    @cached_property
    def children(self) -> dict[int, list[Usage]]:
        """The copies placed inside each definition, in file order. A copy of a definition the file
        doesn't hold is left out."""
        children: dict[int, list[Usage]] = {}
        for usage in self.usages:
            if usage.related in self.definitions:
                children.setdefault(usage.relating, []).append(usage)
        return children

    @cached_property
    def tops(self) -> list[int]:
        """The top assemblies: the definitions that sit in nothing, in file order. One that places
        nothing and has no shape, such as a linked drawing, shows nothing, so it is left out."""
        placed = {usage.related for inside in self.children.values() for usage in inside}
        return [
            d
            for d in self.definitions
            if d not in placed and (d in self.children or d in self.shaped)
        ]

    def product_name(self, definition: int) -> str:
        """The name of the product a definition makes."""
        product = self.formations.get(self.definitions.get(definition, -1), -1)
        return self.products.get(product, "")


@dataclass(frozen=True)
class Node:
    """A node of the tree, as tree.json holds it, and how it is reached, by record numbers: its top
    definition, then the placed copies that lead from there to it."""

    node: dict[str, Any]
    chain: tuple[int, ...]


def scan(path: Path) -> list[dict[str, Any]]:
    """Every node of the tree, parents first, in the shape of TreeNode in tree.json."""
    return [found.node for found in tree(read_records(path))]


def text_page(path: Path) -> str:
    """How the file's raw letters are read: UTF-8 when all of its text is valid UTF-8, else CP1252.
    `read_step` tells OpenCascade the same, so a name gives one path in both reads."""
    decoder = codecs.getincrementaldecoder(UTF8)()
    with path.open("rb") as file:
        try:
            while piece := file.read(PIECE):
                # Plain English letters are valid either way, unless a letter was cut in two.
                if not piece.isascii() or decoder.getstate()[0]:
                    decoder.decode(piece)
            decoder.decode(b"", final=True)
        except UnicodeDecodeError:
            return OLD_LETTERS
    return UTF8


def read_records(path: Path) -> Records:
    """The records that make the tree."""
    records = Records({}, {}, {}, [], set())
    letters = text_page(path)
    for number, kind, values in _records(path):
        if kind == "product":
            records.products[number] = _shown_name(values[1], values[0], letters)
        elif kind == "formation":
            records.formations[number] = _reference(values[2])
        elif kind == "definition":
            records.definitions[number] = _reference(values[2])
        elif kind == "shape":
            records.shaped.add(_reference(values[2]))
        else:
            relating, related = _reference(values[3]), _reference(values[4])
            records.usages.append(
                Usage(number, _shown_name(values[1], values[0], letters), relating, related)
            )
    if not records.definitions:
        raise JobError("NO_PARTS")
    return records


def tree(records: Records) -> list[Node]:
    """Every node of the tree, parents first, with the path OpenCascade gives it."""
    paths = TreePaths()
    nodes: list[Node] = []
    stack = [
        (d, records.product_name(d) or UNNAMED, None, frozenset([d]), (d,))
        for d in reversed(records.tops)
    ]
    while stack:
        definition, name, parent, above, chain = stack.pop()
        path = paths.path(parent, name)
        inside = records.children.get(definition, [])
        kind = "assembly" if inside else "part"
        node = {"path": path, "name": name, "parent": parent, "design": f"#{definition}"}
        nodes.append(Node({**node, "kind": kind}, chain))
        # A broken file could hold an assembly inside itself. That copy is left out.
        stack.extend(
            (usage.related, usage.name, path, above | {usage.related}, (*chain, usage.number))
            for usage in reversed(inside)
            if usage.related not in above
        )
    return nodes


def _records(path: Path) -> Iterator[tuple[int, str, list[bytes]]]:
    """Each tree record, in file order: its number, its kind and its values."""
    with path.open("rb") as file:
        text = file.read(PIECE)
        check_step(text)
        while True:
            more = file.read(PIECE)
            last = not more
            # Where the records read so far end, and what the next piece starts with.
            done = 0
            keep = len(text) - TAIL
            for record in _RECORD.finditer(text):
                values = _ARGUMENTS.match(text, record.end() - 1)
                if values is None and not last and len(text) - record.start() < LONGEST_RECORD:
                    # Maybe cut in two: try again with the next piece, from its number on.
                    keep = record.start() - TAIL
                    break
                done = values.end() if values else record.end()
                number = _ID_BEFORE.search(text, max(0, record.start() - TAIL), record.start())
                if values is None or number is None:
                    continue
                kind = _KINDS[record.group(1)]
                yield int(number.group(1)), kind, _VALUE_RE.findall(values.group(1))
            if last:
                return
            text = text[max(done, keep, 0) :] + more


def _reference(value: bytes) -> int:
    return int(value[1:]) if value.startswith(b"#") else -1


def _shown_name(name: bytes, fallback: bytes, letters: str) -> str:
    """The name OpenCascade shows: the name, or the id when the name is blank or unset."""
    text = _text(name, letters)
    return text if text.strip() else _text(fallback, letters)


def _text(value: bytes, letters: str) -> str:
    """A STEP string as text, its raw letters read as `letters`. Line breaks inside it don't count,
    as the standard says."""
    if not value.startswith(b"'"):
        return ""
    raw = value[1:-1].replace(b"\r", b"").replace(b"\n", b"").decode(letters, errors="replace")
    out: list[str] = []
    page = "latin-1"
    at = 0
    for escape in _ESCAPE.finditer(raw):
        out.append(raw[at : escape.start()])
        at = escape.end()
        wide, wider, byte, high, new_page = escape.groups()
        token = escape.group(0)
        if token == "''":
            out.append("'")
        elif token == "\\\\":
            out.append("\\")
        elif wide is not None:
            out.append(bytes.fromhex(wide).decode("utf-16-be", errors="replace"))
        elif wider is not None:
            out.append(bytes.fromhex(wider).decode("utf-32-be", errors="replace"))
        elif byte is not None:
            out.append(bytes.fromhex(byte).decode("latin-1"))
        elif high is not None:
            out.append(bytes([(ord(high) + 128) & 0xFF]).decode(page, errors="replace"))
        elif new_page is not None:
            page = f"iso8859_{ord(new_page) - ord('A') + 1}"
        else:
            out.append("\n" if token == "\\N\\" else "\t")
    out.append(raw[at:])
    return "".join(out)
