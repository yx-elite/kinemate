"""Piece by piece: reading a STEP file too big for this computer's memory one part of the tree at a
time. See "Piece by piece" in docs/geometry.md.

The "cut" job chooses the pieces and writes each one's cut-out (`cut.py`). A piece holds one or
more branches. A branch is one sub-assembly design with all its copies, such as all forty copies of
one conveyor, so a design is read once however often it is placed. A branch too big for the memory
is split one level deeper, into the designs inside it. Branches then go into pieces in tree order,
evenly, so no piece is bigger than it must be.

Each part of the whole file belongs to exactly one piece. A cut-out names its parts as OpenCascade
reads them from it, which can differ from the whole file in the " #2" of a repeated name, so each
piece lists its parts' paths in the whole file.
"""

from __future__ import annotations

import hashlib
import json
import math
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .cut import Links, core, cut, find_links, runs, write_cut
from .messages import JobError, say, write_json
from .scan import Node, Records, Usage, read_records, tree
from .step_index import build_index


@dataclass(frozen=True)
class Branch:
    """Every copy of the last design, placed along this chain of designs from the top."""

    designs: tuple[int, ...]


@dataclass(frozen=True)
class Piece:
    branches: tuple[Branch, ...]
    # About how big its cut-out is, in bytes.
    size: int


class DesignTree:
    """Which designs are placed inside which, from the scan's records."""

    def __init__(self, records: Records) -> None:
        self.records = records
        self.inside: dict[int, list[Usage]] = {}
        placed = set()
        for usage in records.usages:
            if usage.related in records.definitions:
                self.inside.setdefault(usage.relating, []).append(usage)
                placed.add(usage.related)
        self.tops = [d for d in records.definitions if d not in placed]
        self.usage = {usage.number: usage for usage in records.usages}

    def anchors(self, branches: tuple[Branch, ...]) -> tuple[set[int], set[int]]:
        """The definitions and placed copies the branches keep: the copies along each chain, and
        everything inside its last design."""
        definitions: set[int] = set()
        usages: set[int] = set()
        for branch in branches:
            definitions.update(branch.designs)
            for outer, inner in zip(branch.designs, branch.designs[1:], strict=False):
                usages.update(u.number for u in self.inside.get(outer, []) if u.related == inner)
            todo = [branch.designs[-1]]
            while todo:
                for usage in self.inside.get(todo.pop(), []):
                    usages.add(usage.number)
                    if usage.related not in definitions:
                        definitions.add(usage.related)
                        todo.append(usage.related)
        return definitions, usages

    def split(self, branch: Branch) -> list[Branch]:
        """The branches one level deeper: each different design inside, in file order."""
        inner = dict.fromkeys(u.related for u in self.inside.get(branch.designs[-1], []))
        return [Branch((*branch.designs, design)) for design in inner]

    def designs_of(self, chain: tuple[int, ...]) -> tuple[int, ...]:
        """The designs along a chain of placed copies, from the top."""
        if not chain:
            return ()
        first = self.usage[chain[0]].relating
        return (first, *(self.usage[number].related for number in chain))


def plan(links: Links, designs: DesignTree, most: int) -> list[Piece]:
    """The pieces, each with a cut-out of at most `most` bytes."""
    index = links.index
    # The lists, such as every colour in the file, go into every piece.
    extra = links.listed
    todo = [Branch((top,)) for top in designs.tops]
    sized: list[tuple[Branch, int]] = []
    while todo:
        branch = todo.pop(0)
        size = index.bytes_in_runs(*runs(core(links, *designs.anchors((branch,)))))
        if size + extra <= most:
            sized.append((branch, size))
        elif deeper := designs.split(branch):
            todo[0:0] = deeper
        else:
            name = _product_name(designs.records, branch.designs[-1])
            raise JobError(
                "TOO_BIG", f"The part “{name}” alone needs more memory than this computer has."
            )
    return _share_out(sized, most - extra, extra)


def _share_out(sized: list[tuple[Branch, int]], room: int, extra: int) -> list[Piece]:
    """Puts the branches into as few pieces as fit `room` each, in order, as evenly as it can: a
    branch goes into the piece where the middle of it falls."""
    total = sum(size for _, size in sized)
    for count in range(max(1, math.ceil(total / room)), len(sized) + 1):
        share = total / count
        pieces: list[list[tuple[Branch, int]]] = [[] for _ in range(count)]
        before = 0
        for branch, size in sized:
            pieces[min(count - 1, int((before + size / 2) // share))].append((branch, size))
            before += size
        sizes = [sum(size for _, size in piece) for piece in pieces]
        if all(size <= room for size in sizes):
            return [
                Piece(tuple(branch for branch, _ in piece), size + extra)
                for piece, size in zip(pieces, sizes, strict=True)
                if piece
            ]
    return [Piece((branch,), size + extra) for branch, size in sized]


def _product_name(records: Records, definition: int) -> str:
    product = records.formations.get(records.definitions.get(definition, -1), -1)
    return records.products.get(product, "")


def piece_parts(
    designs: DesignTree, whole: list[Node], piece: Piece, kept: set[int]
) -> dict[str, str]:
    """The parts of a piece: each one's path in its cut-out, and its path in the whole file. `kept`
    are the placed copies its cut-out keeps."""
    own = {branch.designs for branch in piece.branches}
    path_of = {node.chain: node.node["path"] for node in whole}
    records = designs.records
    inside = Records(
        records.products,
        records.formations,
        records.definitions,
        [usage for usage in records.usages if usage.number in kept],
        records.shaped,
    )
    parts: dict[str, str] = {}
    for node in tree(inside):
        if node.node["kind"] != "part" or node.chain not in path_of:
            continue
        chain_designs = designs.designs_of(node.chain) or (designs.tops[0],)
        if any(chain_designs[:length] in own for length in range(1, len(chain_designs) + 1)):
            parts[node.node["path"]] = path_of[node.chain]
    return parts


def cut_job(request: dict[str, Any]) -> None:
    """The "cut" job: writes a cut-out for each piece into the folder `request["pieces"]`, and the
    list of pieces to `request["out"]`."""
    say({"type": "step", "step": "cut"})
    step = Path(request["step"])
    folder = Path(request["pieces"])
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(
        dir=folder, prefix=".index-", ignore_cleanup_errors=True
    ) as temp:
        pieces = _cut_pieces(step, folder, Path(temp), int(request["most"]))
    write_json(
        Path(request["out"]),
        {"format": 1, "sha256": request["sha256"], "recipe": request["recipe"], "pieces": pieces},
    )


def _cut_pieces(step: Path, folder: Path, temp: Path, most: int) -> list[dict[str, Any]]:
    records = read_records(step)
    links = find_links(build_index(step, temp), records)
    designs = DesignTree(records)
    whole = tree(records)
    pieces = plan(links, designs, most)
    out = []
    for done, piece in enumerate(pieces, start=1):
        definitions, usages = designs.anchors(piece.branches)
        key = hashlib.sha256(json.dumps([sorted(definitions), sorted(usages)]).encode()).hexdigest()
        file = folder / f"{key[:20]}.step"
        size = (
            file.stat().st_size
            if file.is_file()
            else write_cut(links, cut(links, definitions, usages), file)
        )
        parts = piece_parts(designs, whole, piece, usages)
        out.append({"key": key[:20], "step": str(file), "bytes": size, "parts": parts})
        say({"type": "count", "done": done, "total": len(pieces)})
    return out
