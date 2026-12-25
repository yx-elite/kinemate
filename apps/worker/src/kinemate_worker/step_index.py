"""Where every record of a STEP file starts, and which records each one points to.

A STEP file is a list of records, such as `#12=PRODUCT('Leg 870',...,(#8));`. A record points to
others by their number, such as `#8`. The cut-out tool needs to follow these links through a file of
30 million records without holding it in memory. So the index lives in files on disk, in a folder
of its own, and the file itself is only mapped, never read in whole. Records are counted in file
order: record 0 is the first one after `DATA;`.

The text is read with numpy, a few megabytes at a time, so a 2 GB file takes seconds, not minutes.
"""

from __future__ import annotations

import mmap
import re
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np

# How much text is read at a time. Each piece needs a few times this in memory.
PIECE = 8 << 20
# The most digits a record number has.
DIGITS = 12
# How many records the link helpers handle at a time, so their memory stays small.
BATCH = 1 << 18

_QUOTE, _HASH, _SEMICOLON, _EQUALS, _ZERO = b"'#;=0"
_SPACES = np.frombuffer(b" \t\r\n", dtype=np.uint8)
# A string or a note, such as /* the builder's note */, up to its end or the end of the text. A
# string is matched too, so a "/*" inside a name starts no note.
_STRING_OR_NOTE = re.compile(rb"'[^']*(?:'|\Z)|/\*.*?(?:\*/|\Z)", re.DOTALL)


@dataclass(frozen=True)
class StepIndex:
    """`starts[i]` is where record i starts, and `starts[n]` where the last one ends. Record i
    points to the records `targets[links[i] : links[i + 1]]`, by their place in the file; -1 is a
    number no record has. `head` is the file's text before the first record."""

    path: Path
    head: bytes
    numbers: np.ndarray
    starts: np.ndarray
    links: np.ndarray
    targets: np.ndarray
    lookup: np.ndarray
    folder: Path

    @property
    def size(self) -> int:
        return len(self.numbers)

    def on_disk(self, name: str, fill: int) -> np.ndarray:
        """A new number for each record, kept in a file next to the index rather than in memory."""
        array = np.memmap(
            self.folder / f"{name}.bin", dtype=np.int32, mode="w+", shape=(self.size,)
        )
        array[:] = fill
        return array

    def places(self, numbers: np.ndarray) -> np.ndarray:
        """The place in the file of each record number, or -1."""
        inside = (numbers >= 0) & (numbers < len(self.lookup))
        return np.where(inside, self.lookup[np.where(inside, numbers, 0)], -1)

    def known_places(self, numbers: Iterable[int]) -> np.ndarray:
        """The places in the file of the record numbers it holds. The others are left out."""
        found = self.places(np.fromiter(numbers, dtype=np.int64))
        return found[found >= 0]

    def bytes_of(self, places: np.ndarray) -> int:
        """How many bytes of text the records at `places` take."""
        return int((self.starts[places + 1] - self.starts[places]).sum())

    def bytes_in_runs(self, firsts: np.ndarray, ends: np.ndarray) -> int:
        """How many bytes of text runs of records take: each from its first place to the place
        after its last."""
        return int((self.starts[ends] - self.starts[firsts]).sum())

    def pointed_to(self, places: np.ndarray) -> np.ndarray:
        """Every link of the records at `places`: the records they point to, -1 included."""
        low, high = self.links[places], self.links[places + 1]
        counts = high - low
        if not counts.sum():
            return np.empty(0, dtype=np.int32)
        within = np.arange(counts.sum()) - np.repeat(np.cumsum(counts) - counts, counts)
        return np.asarray(self.targets[np.repeat(low, counts) + within])

    def links_by_owner(self) -> Iterator[tuple[np.ndarray, np.ndarray]]:
        """Every link, a batch at a time: the record that points, and the one it points to."""
        for first in range(0, self.size, BATCH):
            last = min(first + BATCH, self.size)
            counts = np.diff(self.links[first : last + 1])
            owners = np.repeat(np.arange(first, last, dtype=np.int32), counts)
            yield owners, np.asarray(self.targets[self.links[first] : self.links[last]])


def build_index(path: Path, folder: Path) -> StepIndex:
    """Reads the STEP file at `path` once and keeps its index in `folder`, which must be empty."""
    folder.mkdir(parents=True, exist_ok=True)
    files = {
        name: (folder / f"{name}.bin").open("wb") for name in ("numbers", "starts", "counts", "to")
    }
    with path.open("rb") as file, mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as text:
        head_end = text.find(b"ENDSEC;")
        data = text.find(b"DATA;", head_end) + len(b"DATA;")
        end = text.rfind(b"ENDSEC;")
        head = text[:data]
    if head_end < 0 or data < len(b"DATA;") or end < data:
        raise ValueError(f"{path} has no DATA section")
    whole = np.memmap(path, dtype=np.uint8, mode="r")
    at = data
    while at < end:
        at = _read_piece(whole, at, end, files)
    np.array([end], dtype=np.int64).tofile(files["starts"])
    del whole
    for out in files.values():
        out.close()

    counts = _map(folder, "counts", np.int32)
    with (folder / "links.bin").open("wb") as out:
        total = np.zeros(1, dtype=np.int64)
        total.tofile(out)
        for first in range(0, len(counts), BATCH):
            links = total[-1] + np.cumsum(counts[first : first + BATCH], dtype=np.int64)
            links.tofile(out)
            total = links[-1:]
    del counts
    (folder / "counts.bin").unlink()
    numbers = _map(folder, "numbers", np.int64)
    lookup = np.memmap(
        folder / "lookup.bin", dtype=np.int32, mode="w+", shape=(int(numbers.max()) + 1,)
    )
    lookup[:] = -1
    for first in range(0, len(numbers), BATCH):
        batch = np.asarray(numbers[first : first + BATCH])
        lookup[batch] = np.arange(first, first + len(batch), dtype=np.int32)
    lookup.flush()
    index = StepIndex(
        path,
        head,
        numbers,
        _map(folder, "starts", np.int64),
        _map(folder, "links", np.int64),
        np.empty(0, dtype=np.int32),
        lookup,
        folder,
    )
    to = _map(folder, "to", np.int64)
    with (folder / "targets.bin").open("wb") as out:
        for first in range(0, len(to), BATCH):
            index.places(np.asarray(to[first : first + BATCH])).astype(np.int32).tofile(out)
    del to
    (folder / "to.bin").unlink()
    return replace(index, targets=_map(folder, "targets", np.int32))


def without_notes(text: bytes) -> bytes:
    """STEP text with spaces in place of its notes, so everything else stays where it is. `text`
    starts outside a string and a note."""
    if b"/*" not in text:
        return text
    return _STRING_OR_NOTE.sub(lambda m: m[0] if m[0][:1] == b"'" else b" " * len(m[0]), text)


def _map(folder: Path, name: str, dtype: type) -> np.ndarray:
    file = folder / f"{name}.bin"
    if file.stat().st_size == 0:
        return np.empty(0, dtype=dtype)
    return np.memmap(file, dtype=dtype, mode="r")


def _read_piece(whole: np.ndarray, at: int, end: int, files: dict) -> int:
    """Indexes the records from `at`, a record's start, up to the last record that ends inside
    one piece of text. Gives where the next piece starts."""
    size = PIECE
    while True:
        piece = without_notes(whole[at : min(at + size, end)].tobytes())
        text = np.frombuffer(piece, dtype=np.uint8)
        last = at + size >= end
        # A quote opens or closes a string, and a doubled quote inside one adds two: inside a string
        # the count of quotes so far is odd. uint8 wraps around, which keeps odd and even.
        outside = (np.cumsum(text == _QUOTE, dtype=np.uint8) & 1) == 0
        ends = np.flatnonzero((text == _SEMICOLON) & outside)
        if last or len(ends):
            break
        size *= 2
    stop = len(text) if last else int(ends[-1]) + 1
    text, outside = text[:stop], outside[:stop]

    hashes = np.flatnonzero((text == _HASH) & outside)
    del outside
    # The number after each "#", one digit at a time.
    value = np.zeros(len(hashes), dtype=np.int64)
    length = np.zeros(len(hashes), dtype=np.int64)
    more = np.ones(len(hashes), dtype=bool)
    for k in range(DIGITS):
        digit = text[np.minimum(hashes + 1 + k, stop - 1)].astype(np.int64) - _ZERO
        more &= (digit >= 0) & (digit <= 9)
        value = np.where(more, value * 10 + digit, value)
        length += more
    after = hashes + 1 + length
    for _ in range(4):
        spaces = np.isin(text[np.minimum(after, stop - 1)], _SPACES)
        after = np.where(spaces, after + 1, after)
    defines = (text[np.minimum(after, stop - 1)] == _EQUALS) & (length > 0)
    points = ~defines & (length > 0)

    starts = hashes[defines]
    owners = np.searchsorted(starts, hashes[points], side="right") - 1
    targets = value[points][owners >= 0]
    owners = owners[owners >= 0]
    value[defines].tofile(files["numbers"])
    (starts + at).astype(np.int64).tofile(files["starts"])
    np.bincount(owners, minlength=len(starts)).astype(np.int32).tofile(files["counts"])
    targets.tofile(files["to"])
    return at + stop
