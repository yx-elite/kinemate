"""One machine module as Claude sees it: its parts tree and part list, read once, short answers.

The answers come from tree.json and parts.json alone (see docs/geometry.md). Lengths are mm in the
drawing's own axes. Every list stops at about `SIZE` characters and says how many more there are.
"""

from __future__ import annotations

import json
import math
import re
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from mcp.server.mcpserver.exceptions import ToolError

SIZE = 20_000
"""About how many characters of rows one answer gives, about 5,000 tokens. Paths in a deep tree are
long, so a count of rows says little about the cost. On the test conveyor no answer passed 2,800
characters (docs/ai-runs.md)."""
PATHS = 10
"""The most copies one row lists, each with its place. The rest are counted."""
SAME_LINE = 20
"""The most parts `info` lists on a part's centre line."""
LONG = 1.5
"""A part is long when its longest side is at least this many times its next side."""

Vec = tuple[float, float, float]
_COPY = re.compile(r":\d+$")


def _mm(value: float) -> float:
    # Adding 0.0 turns -0.0 into 0.0.
    return round(value, 1) + 0.0


def _vec(values: Iterable[float]) -> list[float]:
    return [_mm(v) for v in values]


@dataclass
class _Box:
    low: list[float]
    high: list[float]

    def grow(self, low: list[float], high: list[float]) -> None:
        self.low = [min(a, b) for a, b in zip(self.low, low, strict=True)]
        self.high = [max(a, b) for a, b in zip(self.high, high, strict=True)]

    def facts(self) -> dict[str, list[float]]:
        size = [h - lo for lo, h in zip(self.low, self.high, strict=True)]
        centre = [(lo + h) / 2 for lo, h in zip(self.low, self.high, strict=True)]
        return {"size": _vec(size), "at": _vec(centre)}


@dataclass
class _Node:
    path: str
    name: str
    parent: str | None
    design: str
    kind: str
    children: list[str] = field(default_factory=list)
    box: _Box | None = None


@dataclass
class Machine:
    up: str
    nodes: dict[str, _Node]
    roots: list[str]
    parts: dict[str, dict[str, Any]]
    shapes: dict[str, dict[str, Any]]
    skipped: dict[str, str]
    copies: dict[str, list[str]]

    @classmethod
    def read(cls, tree: Path, parts: Path, up: str) -> Machine:
        tree_file = json.loads(tree.read_text(encoding="utf-8"))
        parts_file = json.loads(parts.read_text(encoding="utf-8"))
        nodes: dict[str, _Node] = {}
        roots: list[str] = []
        copies: dict[str, list[str]] = defaultdict(list)
        for raw in tree_file["nodes"]:
            node = _Node(raw["path"], raw["name"], raw["parent"], raw["design"], raw["kind"])
            nodes[node.path] = node
            copies[node.design].append(node.path)
            if node.parent is None:
                roots.append(node.path)
            else:
                nodes[node.parent].children.append(node.path)
        placed = {part["path"]: part for part in parts_file["parts"]}
        # An assembly's box holds every placed part inside it.
        for path, part in placed.items():
            low, high = part["box"]
            at: str | None = path
            while at is not None and at in nodes:
                node = nodes[at]
                if node.box is None:
                    node.box = _Box(list(low), list(high))
                else:
                    node.box.grow(low, high)
                at = node.parent
        skipped = {item["path"]: item["why"] for item in parts_file["skipped"]}
        return cls(up, nodes, roots, placed, parts_file["shapes"], skipped, dict(copies))

    def _node(self, path: str) -> _Node:
        node = self.nodes.get(path)
        if node is None:
            raise ToolError(
                f"No part or assembly has the path '{path}'. Copy a path from overview, "
                "list_children or search_parts."
            )
        return node

    def _rows(self, paths: Iterable[str]) -> dict[str, Any]:
        """Paths grouped by design, in the order they first come: one row per different part."""
        groups: dict[str, list[str]] = {}
        for path in paths:
            groups.setdefault(self.nodes[path].design, []).append(path)
        rows: list[dict[str, Any]] = []
        size = 0
        for members in groups.values():
            first = self.nodes[members[0]]
            row: dict[str, Any] = {"name": _COPY.sub("", first.name), "kind": first.kind}
            row["copies"] = len(members)
            if first.box is not None:
                row["size"] = first.box.facts()["size"]
            # Each copy's own place: copies of one design sit in different places.
            row["paths"] = [self._place(path) for path in members[:PATHS]]
            if len(members) > PATHS:
                row["morePaths"] = len(members) - PATHS
            size += len(json.dumps(row, ensure_ascii=False))
            if size > SIZE and rows:
                break
            rows.append(row)
        return _limited(rows, len(groups) - len(rows))

    def _place(self, path: str) -> dict[str, Any]:
        box = self.nodes[path].box
        return {"path": path} | ({"at": box.facts()["at"]} if box is not None else {})

    def box(self) -> _Box:
        """The box around the whole machine: endless the wrong way round while it has no parts."""
        whole = _Box([math.inf] * 3, [-math.inf] * 3)
        for root in self.roots:
            box = self.nodes[root].box
            if box is not None:
                whole.grow(box.low, box.high)
        return whole

    def overview(self) -> dict[str, Any]:
        whole = self.box()
        part_designs = {n.design for n in self.nodes.values() if n.kind == "part"}
        repeated = sorted(
            (d for d in part_designs if len(self.copies[d]) > 1),
            key=lambda d: -len(self.copies[d]),
        )
        top = self.roots if len(self.roots) > 1 else self.nodes[self.roots[0]].children
        return {
            "name": " + ".join(self.nodes[root].name for root in self.roots),
            "units": "mm",
            "up": f"+{self.up.upper()}",
            **(whole.facts() if self.parts else {}),
            "counts": {
                "assemblies": sum(n.kind == "assembly" for n in self.nodes.values()),
                "parts": sum(n.kind == "part" for n in self.nodes.values()),
                "differentParts": len(part_designs),
                "repeatedParts": len(repeated),
                "partsWithNoSolid": len(self.skipped),
            },
            "top": self._rows(top),
            "mostCopies": [
                f"{_COPY.sub('', self.nodes[self.copies[d][0]].name)} \u00d7{len(self.copies[d])}"
                for d in repeated[:10]
            ],
        }

    def children(self, path: str) -> dict[str, Any]:
        node = self._node(path)
        if node.kind == "part":
            raise ToolError(f"'{path}' is a part, so nothing is inside it. Try part_info.")
        return self._rows(node.children)

    def search(self, text: str) -> dict[str, Any]:
        words = text.strip().casefold()
        if not words:
            raise ToolError("Give a word to search for, such as 'cylinder' or 'stopper'.")
        return self._rows(p for p, n in self.nodes.items() if words in n.name.casefold())

    def region(self, low: list[float], high: list[float]) -> dict[str, Any]:
        if len(low) != 3 or len(high) != 3:
            raise ToolError("Give low and high as three numbers each: X, Y and Z in mm.")
        if any(lo > h for lo, h in zip(low, high, strict=True)):
            raise ToolError("Each low number must be at most its high number.")
        return self._rows(
            path
            for path, part in self.parts.items()
            if all(lo <= c <= h for lo, c, h in zip(low, part["center"], high, strict=True))
        )

    def info(self, path: str) -> dict[str, Any]:
        node = self._node(path)
        parents = []
        at = node.parent
        while at is not None:
            parents.append(at)
            at = self.nodes[at].parent
        copies = self.copies[node.design]
        facts: dict[str, Any] = {
            "path": path,
            "name": _COPY.sub("", node.name),
            "kind": node.kind,
            "insideOf": parents[::-1],
            "copies": len(copies),
            "otherCopies": [p for p in copies if p != path][:PATHS],
        }
        if node.box is not None:
            facts |= node.box.facts()
        if node.kind == "assembly":
            facts["children"] = len(node.children)
            return facts
        if path in self.skipped:
            facts["noSolid"] = self.skipped[path]
            return facts
        return facts | self._shape_facts(self.parts[path])

    def _shape_facts(self, part: dict[str, Any]) -> dict[str, Any]:
        shape = self.shapes[part["shape"]]
        low, high = shape["box"]
        sides = [h - lo for lo, h in zip(low, high, strict=True)]
        order = sorted(range(3), key=lambda i: -sides[i])
        length, across, thin = (sides[i] for i in order)
        # The longest side of the part's own box, turned as the part is placed.
        column = part["transform"][4 * order[0] : 4 * order[0] + 3]
        norm = math.sqrt(sum(c * c for c in column)) or 1.0
        along: Vec = (column[0] / norm, column[1] / norm, column[2] / norm)
        long = length >= LONG * across
        facts: dict[str, Any] = {
            "shape": {
                "volume": _mm(shape["volume"]),
                "area": _mm(shape["area"]),
                "ownSize": _vec(sides),
                "long": long,
                "round": long and _round(shape, length, across, thin),
                "fastener": shape["fastener"],
            },
            "centreLine": {"through": _vec(part["center"]), "along": _vec(along)},
        }
        facts["sameLine"] = self._same_line(part, along, length / 2, across)
        return facts

    def _same_line(
        self, part: dict[str, Any], along: Vec, half: float, across: float
    ) -> list[dict[str, Any]]:
        """Other parts whose centre sits on this part's centre line, within its length and theirs:
        a rod in its barrel, a roller on its rod."""
        tolerance = max(0.5, 0.1 * across)
        found = []
        for path, other in self.parts.items():
            if other is part:
                continue
            gap = [o - c for o, c in zip(other["center"], part["center"], strict=True)]
            offset = sum(g * a for g, a in zip(gap, along, strict=True))
            off_line = math.dist(gap, [offset * a for a in along])
            reach = max(h - lo for lo, h in zip(*other["box"], strict=True)) / 2
            if off_line <= tolerance and abs(offset) <= half + reach:
                found.append((abs(offset), path, offset))
        found.sort()
        return [
            {"path": path, "name": _COPY.sub("", self.nodes[path].name), "offset": _mm(offset)}
            for _, path, offset in found[:SAME_LINE]
        ]


def _round(shape: dict[str, Any], length: float, across: float, thin: float) -> bool:
    """Whether a long part's cross-section looks round rather than square. Both hold their volume
    differently around the long axis, so the smallest moment tells them apart, hollow or not."""
    if thin < 0.9 * across:
        return False
    side = (across + thin) / 2
    fill = shape["volume"] / (length * across * thin)
    if fill > math.pi / 4 + 0.02:
        return False
    spread = shape["moments"][0] / (shape["volume"] * side * side)
    as_round = (2 - 4 * fill / math.pi) / 8
    as_square = (2 - fill) / 6
    return abs(spread - as_round) < abs(spread - as_square)


def _limited(rows: list[dict[str, Any]], more: int) -> dict[str, Any]:
    answer: dict[str, Any] = {"rows": rows}
    if more > 0:
        answer["more"] = f"and {more:,} more, narrow your search"
    return answer
