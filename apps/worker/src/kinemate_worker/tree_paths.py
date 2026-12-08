"""The one rule for naming each node of a parts tree. The quick scan of the STEP text and the full
read with OpenCascade both use it, so a part keeps its path whichever one found it."""

from __future__ import annotations


class TreePaths:
    """Gives each node its path: the names from the top down, joined by "/", such as
    "Line/Conveyor:1/Leg 870:3". Paths are ids, so each must be unique in a file. A path seen
    before gets " #2", then " #3", in the order the nodes come. Give the nodes in file order,
    each parent before its children."""

    def __init__(self) -> None:
        self._seen: set[str] = set()

    def path(self, parent: str | None, name: str) -> str:
        base = name if parent is None else f"{parent}/{name}"
        path, copy = base, 1
        while path in self._seen:
            copy += 1
            path = f"{base} #{copy}"
        self._seen.add(path)
        return path
