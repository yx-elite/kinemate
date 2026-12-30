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
from .scan import Node, Records, read_records, tree
from .step_index import build_index

# How a cut-out is made from what its piece keeps (cut.py). It goes into each piece's key, so raise
# it when that changes: no cut-out made the old way, or fast reopen copy of one, is used again.
CUT_RECIPE = 1


@dataclass(frozen=True)
class Branch:
    """Every copy of the last design, placed along this chain of designs from the top."""

    designs: tuple[int, ...]


@dataclass(frozen=True)
class Piece:
    branches: tuple[Branch, ...]
    # About how big its cut-out is, in bytes.
    size: int


def anchors(records: Records, branches: tuple[Branch, ...]) -> tuple[set[int], set[int]]:
    """The definitions and placed copies the branches keep: the copies along each chain, and
    everything inside its last design."""
    definitions: set[int] = set()
    usages: set[int] = set()
    for branch in branches:
        definitions.update(branch.designs)
        for outer, inner in zip(branch.designs, branch.designs[1:], strict=False):
            usages.update(u.number for u in records.children.get(outer, []) if u.related == inner)
        todo = [branch.designs[-1]]
        while todo:
            for usage in records.children.get(todo.pop(), []):
                usages.add(usage.number)
                if usage.related not in definitions:
                    definitions.add(usage.related)
                    todo.append(usage.related)
    return definitions, usages


def split(records: Records, branch: Branch) -> list[Branch]:
    """The branches one level deeper: each different design inside, in file order."""
    inner = dict.fromkeys(u.related for u in records.children.get(branch.designs[-1], []))
    return [Branch((*branch.designs, design)) for design in inner]


def plan(links: Links, records: Records, most: int) -> list[Piece]:
    """The pieces, each with a cut-out of at most `most` bytes."""
    index = links.index
    # The lists, such as every colour in the file, go into every piece.
    extra = links.listed
    todo = [Branch((top,)) for top in records.tops]
    sized: list[tuple[Branch, int]] = []
    while todo:
        branch = todo.pop(0)
        size = index.bytes_in_runs(*runs(core(links, *anchors(records, (branch,)))))
        if size + extra <= most:
            sized.append((branch, size))
        elif deeper := split(records, branch):
            todo[0:0] = deeper
        else:
            name = records.product_name(branch.designs[-1])
            raise JobError("TOO_BIG", part=name)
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


def piece_parts(
    records: Records, whole: list[Node], definitions: set[int], usages: set[int]
) -> dict[str, str]:
    """The parts of a piece: each one's path in its cut-out, and its path in the whole file.
    `definitions` and `usages` are what its cut-out keeps, so its tree is built from those alone,
    as OpenCascade reads it from the cut-out."""
    path_of = {node.chain: node.node["path"] for node in whole}
    inside = Records(
        records.products,
        records.formations,
        {d: formation for d, formation in records.definitions.items() if d in definitions},
        [usage for usage in records.usages if usage.number in usages],
        records.shaped,
    )
    return {
        node.node["path"]: path_of[node.chain]
        for node in tree(inside)
        if node.node["kind"] == "part"
    }


def cut_job(request: dict[str, Any]) -> None:
    """The "cut" job: writes a cut-out for each piece into the folder `request["pieces"]`, and the
    list of pieces to `request["out"]`, with the whole file's parts tree."""
    say({"type": "step", "step": "cut"})
    step = Path(request["step"])
    folder = Path(request["pieces"])
    folder.mkdir(parents=True, exist_ok=True)
    out = Path(request["out"])
    records = read_records(step)
    whole = tree(records)
    # In the job's folder, never beside the cut-outs, which every Kinemate on this computer shares:
    # Cancel can stop the worker before it deletes this, and then it goes with the job's folder.
    with tempfile.TemporaryDirectory(
        dir=out.parent, prefix="index-", ignore_cleanup_errors=True
    ) as temp:
        pieces = _cut_pieces(step, records, whole, folder, Path(temp), int(request["most"]))
    made_from = {"sha256": request["sha256"], "recipe": request["recipe"]}
    nodes = [node.node for node in whole]
    write_json(out, {"format": 1, **made_from, "pieces": pieces, "nodes": nodes})


def _cut_pieces(
    step: Path, records: Records, whole: list[Node], folder: Path, temp: Path, most: int
) -> list[dict[str, Any]]:
    links = find_links(build_index(step, temp), records)
    pieces = plan(links, records, most)
    out = []
    # A cut-out can hold more than its branches: with one third of a sub-assembly from station A and
    # another from station B, it holds both thirds of both. The first piece with a part keeps it.
    taken: set[str] = set()
    for done, piece in enumerate(pieces, start=1):
        definitions, usages = anchors(records, piece.branches)
        fingerprint = [CUT_RECIPE, sorted(definitions), sorted(usages)]
        key = hashlib.sha256(json.dumps(fingerprint).encode()).hexdigest()
        file = folder / f"{key[:20]}.step"
        size = (
            file.stat().st_size
            if file.is_file()
            else write_cut(links, cut(links, definitions, usages), file)
        )
        found = piece_parts(records, whole, definitions, usages)
        parts = {own: path for own, path in found.items() if path not in taken}
        taken.update(parts.values())
        out.append({"key": key[:20], "step": str(file), "bytes": size, "parts": parts})
        say({"type": "count", "done": done, "total": len(pieces)})
    return out
