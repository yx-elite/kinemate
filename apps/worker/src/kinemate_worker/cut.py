"""Cut-outs: a small STEP file that holds only some branches of a big one.

A cut-out keeps the top assembly, the path down to each branch it keeps, and everything inside
those branches, with every record number unchanged. So OpenCascade reads each part of a cut-out in
the same place in the machine as in the whole file, and with the same name.

Which records a branch needs comes from the links between records (`StepIndex`), in three rounds:

1. **Anchors and decorations.** Anchors are the definitions (PRODUCT_DEFINITION) and placed copies
   (NEXT_ASSEMBLY_USAGE_OCCURRENCE) the scan finds. A decoration points to anchors, such as a part's
   shape link (SHAPE_DEFINITION_REPRESENTATION) or a copy's place in its assembly
   (CONTEXT_DEPENDENT_SHAPE_REPRESENTATION). A decoration is kept when every anchor it points to is
   kept. What kept anchors and decorations point to is kept too: products, shape records, units.
2. **Shape links.** Some records point to nothing that leads to an anchor and nothing points to
   them, such as the link from a part's shape record to its solid
   (SHAPE_REPRESENTATION_RELATIONSHIP).
   Each one owns what only it leads to, such as the solid and all its faces. It is kept, with what
   it owns, when every record of round 1 it points to is kept.
3. **Lists.** A record like those of round 2, but with a list, such as the one list of every colour
   in the file (MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION). Each thing in its list is
   kept when every record of rounds 1 and 2 it leads to is kept, and the list is written again
   without the others.

Anything shared, such as a colour used by many parts, is kept when anything kept points to it.
"""

from __future__ import annotations

import os
import re
import uuid
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

import numpy as np

from .scan import Records
from .step_index import BATCH, StepIndex, without_notes

# The end of a STEP file, after its last record.
_END = b"ENDSEC;\nEND-ISO-10303-21;\n"
# A simple record: its number, its kind and its values.
_SIMPLE = re.compile(rb"#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\((.*)\)\s*;\s*$", re.DOTALL)
_REFERENCE = re.compile(rb"#(\d+)")
_LIST = re.compile(rb"\(\s*#\d+(?:\s*,\s*#\d+)*\s*\)")
_STRING = re.compile(rb"'(?:[^']|'')*'")
# A label for a record more than one source reaches.
_SHARED = -2


@dataclass(frozen=True)
class Owned:
    """Where each source leads out of what it owns, to a record of an earlier round: pairs of
    `entry_sources` and `entry_targets`."""

    sources: np.ndarray
    entry_sources: np.ndarray
    entry_targets: np.ndarray

    def failing(self, kept: np.ndarray) -> np.ndarray:
        """The sources that lead to a record not in `kept`."""
        return np.unique(self.entry_sources[~kept[self.entry_targets]])


@dataclass(frozen=True)
class Links:
    """What the cut-outs of one file need, worked out once for all its pieces."""

    index: StepIndex
    # Round 1: the records anchors and decorations lead to, and each decoration's anchors.
    content: np.ndarray
    decorations: dict[int, frozenset[int]]
    # Round 2: the shape links. `earlier` is round 1 and what shape links own.
    shapes: Owned
    earlier: np.ndarray
    # Round 3: the list records, by place, and each record they point to. Every piece keeps the
    # lists and what those records own, which takes about `listed` bytes.
    lists: dict[int, bytes]
    items: Owned
    listed: int


def find_links(index: StepIndex, records: Records) -> Links:
    """Sorts every record of the file into its round."""
    anchor = np.zeros(index.size, dtype=bool)
    anchor[index.known_places(records.definitions)] = True
    anchor[index.known_places(usage.number for usage in records.usages)] = True

    # Everything that leads to an anchor, found by going over every link until nothing changes.
    leads = anchor.copy()
    referenced = np.zeros(index.size, dtype=bool)
    changed = True
    while changed:
        changed = False
        for owners, targets in index.links_by_owner():
            known = targets >= 0
            owners, targets = owners[known], targets[known]
            referenced[targets] = True
            hit = owners[leads[targets]]
            new = hit[~leads[hit]]
            if len(new):
                leads[new] = True
                changed = True
    decorations = _anchors_of(index, anchor, leads & ~anchor)
    roots = np.flatnonzero(~referenced & ~leads)
    seeds = np.flatnonzero(leads)
    del anchor, referenced, leads
    content = closure(index, seeds)
    with index.path.open("rb") as file:
        texts = {int(root): _record_text(file, index, int(root)) for root in roots}
    lists = {root: text for root, text in texts.items() if _list_record(text)}
    shape_links = np.array([root for root in texts if root not in lists], dtype=np.int64)
    shapes, owned = _own(index, shape_links, content)
    earlier = content | owned
    del owned
    items = _pointed_to(index, np.array(list(lists), dtype=np.int64)).astype(np.int64)
    items, owned = _own(index, np.unique(items[items >= 0]), earlier)
    listed = index.bytes_of(np.array(list(lists), dtype=np.int64)) + index.bytes_in_runs(
        *runs(owned)
    )
    return Links(index, content, decorations, shapes, earlier, lists, items, listed)


def _anchors_of(
    index: StepIndex, anchor: np.ndarray, decorated: np.ndarray
) -> dict[int, frozenset[int]]:
    """The anchors each decoration leads to."""
    direct = {
        int(place): [int(t) for t in index.pointed_to(np.array([place])) if t >= 0]
        for place in np.flatnonzero(decorated)
    }
    found: dict[int, frozenset[int]] = {}

    def anchors(place: int) -> frozenset[int]:
        if place not in found:
            found[place] = frozenset()  # A loop in a broken file ends here.
            out: set[int] = set()
            for target in direct[place]:
                if anchor[target]:
                    out.add(target)
                elif decorated[target]:
                    out |= anchors(target)
            found[place] = frozenset(out)
        return found[place]

    for place in direct:
        anchors(place)
    return found


def closure(index: StepIndex, seeds: np.ndarray, stop: np.ndarray | None = None) -> np.ndarray:
    """Every record `seeds` lead to, the seeds included. Records in `stop` are reached but not
    followed."""
    reached = np.zeros(index.size, dtype=bool)
    reached[seeds] = True
    fresh = reached.copy()
    while True:
        if stop is not None:
            np.greater(fresh, stop, out=fresh)
        found = np.zeros(index.size, dtype=bool)
        for places in _marked(fresh):
            targets = index.pointed_to(places)
            found[targets[targets >= 0]] = True
        del fresh
        # Found and not reached before.
        np.greater(found, reached, out=found)
        if not found.any():
            return reached
        reached |= found
        fresh = found


def _marked(mask: np.ndarray) -> Iterator[np.ndarray]:
    """The places marked in `mask`, a batch at a time, so no list of them is ever whole."""
    for at in range(0, len(mask), BATCH * 16):
        places = np.flatnonzero(mask[at : at + BATCH * 16]) + at
        for first in range(0, len(places), BATCH):
            yield places[first : first + BATCH]


def _pointed_to(index: StepIndex, places: np.ndarray) -> np.ndarray:
    found = [index.pointed_to(places[at : at + BATCH]) for at in range(0, len(places), BATCH)]
    return np.concatenate(found) if found else np.empty(0, dtype=np.int32)


def _own(index: StepIndex, sources: np.ndarray, earlier: np.ndarray) -> tuple[Owned, np.ndarray]:
    """Labels each record with the one source that reaches it without passing a record in
    `earlier`, and finds where each source leads into `earlier`. A source in `earlier` leads to
    itself. What two sources reach is shared: where it leads belongs to neither. Gives the records
    the sources reach, too."""
    label = index.on_disk("label", -1)
    entries = [(sources[earlier[sources]], sources[earlier[sources]])]
    changed = np.zeros(index.size, dtype=bool)
    changed[sources[~earlier[sources]]] = True
    label[sources[~earlier[sources]]] = sources[~earlier[sources]]
    while changed.any():
        frontier, changed = changed, np.zeros(index.size, dtype=bool)
        for places in _marked(frontier):
            counts = index.links[places + 1] - index.links[places]
            labels = np.repeat(label[places], counts)
            targets = index.pointed_to(places)
            known = targets >= 0
            targets, labels = targets[known], labels[known]
            stops = earlier[targets]
            own = stops & (labels >= 0)
            entries.append((labels[own].astype(np.int64), targets[own].astype(np.int64)))
            changed[_label(label, targets[~stops], labels[~stops])] = True
        del frontier
    entry_sources, entry_targets = (np.concatenate(side) for side in zip(*entries, strict=True))
    reached = np.zeros(index.size, dtype=bool)
    for at in range(0, index.size, BATCH * 16):
        reached[at : at + BATCH * 16] = label[at : at + BATCH * 16] != -1
    return Owned(sources, entry_sources, entry_targets), reached


def _label(label: np.ndarray, targets: np.ndarray, labels: np.ndarray) -> np.ndarray:
    """Gives each target its label, or -2 when two labels reach it. Returns the targets that
    changed."""
    if not len(targets):
        return targets
    order = np.lexsort((labels, targets))
    targets, labels = targets[order], labels[order]
    first = np.flatnonzero(np.r_[True, targets[1:] != targets[:-1]])
    lowest = labels[first]
    highest = np.maximum.reduceat(labels, first)
    unique = targets[first]
    new = np.where(lowest == highest, lowest, _SHARED)
    old = label[unique]
    final = np.where(old == -1, new, np.where(old == new, old, _SHARED))
    changed = final != old
    label[unique[changed]] = final[changed]
    return unique[changed]


@dataclass(frozen=True)
class Cut:
    """The records one cut-out keeps, and the lists it writes again, by their place."""

    kept: np.ndarray
    rewritten: dict[int, bytes]


def core(links: Links, definitions: Iterable[int], usages: Iterable[int]) -> np.ndarray:
    """Rounds 1 and 2 of a cut-out: the anchors with these record numbers, the decorations that
    lean only on them, what they point to, and the shape links that lean only on those."""
    anchors = links.index.known_places([*definitions, *usages])
    on = set(anchors.tolist())
    decorations = [place for place, needs in links.decorations.items() if needs and needs <= on]
    seeds = np.concatenate([anchors, np.array(decorations, dtype=np.int64)])
    kept = closure(links.index, seeds) & links.content
    shapes = np.setdiff1d(links.shapes.sources, links.shapes.failing(kept))
    return kept | closure(links.index, shapes, stop=links.content)


def cut(links: Links, definitions: Iterable[int], usages: Iterable[int]) -> Cut:
    """The cut-out that keeps the definitions and placed copies with these record numbers."""
    kept = core(links, definitions, usages)
    dropped = set(links.index.numbers[links.items.failing(kept)].tolist())
    rewritten: dict[int, bytes] = {}
    for place, text in links.lists.items():
        better = _without(text, dropped)
        if better is not None:
            rewritten[place] = better
    items = links.index.known_places(
        int(n) for text in rewritten.values() for n in _REFERENCE.findall(text)
    )
    kept |= closure(links.index, items, stop=links.earlier)
    kept[list(rewritten)] = True
    return Cut(kept, rewritten)


def _record_text(file: BinaryIO, index: StepIndex, place: int) -> bytes:
    """The text of the record at `place`, read from `file`, the STEP file."""
    file.seek(int(index.starts[place]))
    text = without_notes(file.read(int(index.starts[place + 1] - index.starts[place])))
    return text[: text.rindex(b";") + 1]


def _list_record(text: bytes) -> bool:
    """True for a simple record with a list of references, whose strings hold no "#"."""
    match = _SIMPLE.match(text)
    if match is None or any(b"#" in s for s in _STRING.findall(match.group(3))):
        return False
    return _LIST.search(_STRING.sub(b"''", match.group(3))) is not None


def _without(text: bytes, dropped: set[int]) -> bytes | None:
    """The list record `text` without the dropped records in its lists, or None when it can't be
    kept: it points to a dropped record outside a list, or a list is left empty."""
    match = _SIMPLE.match(text)
    assert match is not None
    values = match.group(3)
    out = bytearray()
    at = 0
    for found in _LIST.finditer(values):
        out += values[at : found.start()]
        at = found.end()
        good = [n for n in _REFERENCE.findall(found.group(0)) if int(n) not in dropped]
        if not good:
            return None
        out += b"(" + b",".join(b"#" + n for n in good) + b")"
    out += values[at:]
    if any(int(n) in dropped for n in _REFERENCE.findall(bytes(out))):
        return None
    return b"#" + match.group(1) + b"=" + match.group(2) + b"(" + bytes(out) + b");"


def write_cut(links: Links, found: Cut, out: Path) -> int:
    """Writes the cut-out to `out` in one step, so a reader sees all of it or none of it. Gives
    its size in bytes. A write that fails, such as on a full disk, leaves nothing behind. Cancel
    stops the worker before it can delete its file, so the helper deletes any ".cutting-" file it
    finds before the next job (removeUnfinishedSaves in packages/workspace)."""
    index = links.index
    temp = out.with_name(f".cutting-{uuid.uuid4().hex}{out.suffix}")
    try:
        with index.path.open("rb") as source, temp.open("wb") as target:
            target.write(index.head + b"\n")
            firsts, ends = runs(found.kept)
            for first, end in zip(firsts.tolist(), ends.tolist(), strict=True):
                # A list written again sits inside a run: copy up to it, write it, and go on.
                for place in sorted(p for p in found.rewritten if first <= p < end):
                    _copy(source, target, int(index.starts[first]), int(index.starts[place]))
                    target.write(found.rewritten[place] + b"\n")
                    first = place + 1
                _copy(source, target, int(index.starts[first]), int(index.starts[end]))
            target.write(_END)
        os.replace(temp, out)
    except BaseException:
        temp.unlink(missing_ok=True)
        raise
    return out.stat().st_size


def runs(kept: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The kept records as runs of neighbours in the file, so each run is copied in one go: the
    first place of each run, and the place after its last."""
    if not len(kept):
        return np.empty(0, dtype=np.int64), np.empty(0, dtype=np.int64)
    firsts = np.flatnonzero(kept[1:] > kept[:-1]) + 1
    ends = np.flatnonzero(kept[:-1] > kept[1:]) + 1
    if kept[0]:
        firsts = np.r_[0, firsts]
    if kept[-1]:
        ends = np.r_[ends, len(kept)]
    return firsts, ends


def _copy(source, target, start: int, end: int) -> None:
    source.seek(start)
    left = end - start
    while left > 0:
        chunk = source.read(min(left, 16 << 20))
        if not chunk:
            break
        target.write(chunk)
        left -= len(chunk)
