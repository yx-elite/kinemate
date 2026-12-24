"""The one rule for naming each node of a parts tree. The quick scan of the STEP text and the full
read with OpenCascade both use it, so a part keeps its path whichever one found it."""

from __future__ import annotations

# Stands for "/" inside a name, such as "Bracket L/R", so "/" only ever splits a path into its
# names: a division slash, which looks the same.
SLASH_IN_NAME = "\u2215"
# Stands for the name of a top part or assembly that has none in the file, so no path is empty. One
# deeper down has a path without it, such as "Line/", which saved motion may name.
UNNAMED = "Unnamed"


class TreePaths:
    """Gives each node its path: the names from the top down, joined by "/", such as
    "Line/Conveyor:1/Leg 870:3". A "/" inside a name becomes `SLASH_IN_NAME`. Paths are ids, so
    each must be unique in a file. A path seen before gets " #2", then " #3", in the order the
    nodes come. Give the nodes in file order, each parent before its children."""

    def __init__(self) -> None:
        self._seen: set[str] = set()
        # The last copy number given for each path, so 16,000 bolts with one name never count up
        # from 2 again for each new bolt. Every number up to it is taken.
        self._next: dict[str, int] = {}

    def path(self, parent: str | None, name: str) -> str:
        name = name.replace("/", SLASH_IN_NAME)
        base = (name or UNNAMED) if parent is None else f"{parent}/{name}"
        path, copy = base, self._next.get(base, 1)
        while path in self._seen:
            copy += 1
            path = f"{base} #{copy}"
        self._next[base] = copy
        self._seen.add(path)
        return path
