"""Read every part of a STEP file, with a fingerprint of its shape and where it sits."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .part_list import designs, part_list
from .step_doc import read_step

# Two exports never write a shape to the last digit, so fingerprints match within this share.
TOLERANCE = 0.005


@dataclass(frozen=True)
class Fingerprint:
    """The same for a part wherever it sits, turned or mirrored. Exact shape, in mm."""

    volume: float
    area: float
    # How the volume spreads around its three main axes, smallest first.
    moments: tuple[float, float, float]

    def matches(self, other: Fingerprint) -> bool:
        pairs = [(self.volume, other.volume), (self.area, other.area)]
        pairs += zip(self.moments, other.moments, strict=True)
        return all(abs(a - b) <= TOLERANCE * max(abs(a), abs(b)) for a, b in pairs)


@dataclass(frozen=True)
class Part:
    """One placed copy of a part. `path` is its place in the tree, unique within one file, and
    `center` its centre of volume."""

    path: str
    name: str
    fingerprint: Fingerprint
    center: np.ndarray


@dataclass(frozen=True)
class StepParts:
    parts: list[Part]
    # Parts with no volume, such as surfaces or sketches. They can't be fingerprinted.
    skipped: list[str]


def read_parts(path: Path) -> StepParts:
    found = part_list(designs(read_step(path)), lambda _done, _total: None, exact=True)
    fingerprints = {
        key: Fingerprint(shape["volume"], shape["area"], tuple(shape["moments"]))
        for key, shape in found["shapes"].items()
    }
    parts = [
        Part(
            part["path"],
            found["shapes"][part["shape"]]["name"],
            fingerprints[part["shape"]],
            np.array(part["center"]),
        )
        for part in found["parts"]
    ]
    return StepParts(parts, [skipped["path"] for skipped in found["skipped"]])
