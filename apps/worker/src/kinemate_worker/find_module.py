"""Find where a module sits inside a bigger assembly, such as a full line, by its part shapes.

Names are never used: people rename parts and files, and the revision is often part of the name.
"""

from __future__ import annotations

import argparse
import bisect
import itertools
import json
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .step_parts import TOLERANCE, Part, read_parts

# A part counts as in place when its centre lands this close to a part of the same shape.
NEAR_MM = 1.0
# A placement must put at least this share of the module's parts in place to count as found.
ENOUGH = 0.5
# Three anchor parts fix a placement. Trying this many of the rarest shapes keeps the search small.
ANCHORS = 12
# The smallest anchor triangle, as a share of the module size squared. Thinner ones fix turns badly.
MIN_TRIANGLE = 0.01


@dataclass(frozen=True)
class Placement:
    """Where one copy of the module sits: line = rotation @ module + shift, in mm."""

    rotation: np.ndarray
    shift: np.ndarray
    # A mirror image of the module, such as a left-hand copy of a right-hand station.
    mirrored: bool
    # Module part path to the line part it landed on.
    matched: dict[str, str]
    # Module parts with no same-shaped part at their spot: changed, moved or removed in the line.
    unmatched: list[str]


class Shapes:
    """The parts of an assembly, looked up by shape and by position."""

    def __init__(self, parts: Sequence[Part]) -> None:
        self.parts = sorted(parts, key=lambda part: part.fingerprint.volume)
        self._volumes = [part.fingerprint.volume for part in self.parts]
        self.by_path = {part.path: part for part in parts}
        self._cells: dict[tuple[int, int, int], list[Part]] = {}
        for part in parts:
            self._cells.setdefault(_cell(part.center), []).append(part)

    def like(self, part: Part) -> list[Part]:
        """Parts with the same shape as `part`."""
        volume = part.fingerprint.volume
        low = bisect.bisect_left(self._volumes, volume * (1 - TOLERANCE))
        high = bisect.bisect_right(self._volumes, volume * (1 + TOLERANCE))
        return [
            other for other in self.parts[low:high] if part.fingerprint.matches(other.fingerprint)
        ]

    def at(self, point: np.ndarray, part: Part, taken: set[str]) -> Part | None:
        """A free part with the same shape as `part`, centred within NEAR_MM of `point`."""
        x, y, z = _cell(point)
        for cell in itertools.product((x - 1, x, x + 1), (y - 1, y, y + 1), (z - 1, z, z + 1)):
            for other in self._cells.get(cell, []):
                close = np.linalg.norm(other.center - point) <= NEAR_MM
                if (
                    close
                    and other.path not in taken
                    and part.fingerprint.matches(other.fingerprint)
                ):
                    return other
        return None


def find_module(module: Sequence[Part], line: Sequence[Part]) -> list[Placement]:
    """Every copy of `module` in `line`, best first. A line part belongs to one copy at most."""
    shapes = Shapes(line)
    taken: set[str] = set()
    found: list[Placement] = []
    while True:
        best = _best_placement(module, shapes, taken)
        if best is None or len(best.matched) < ENOUGH * len(module):
            return found
        found.append(best)
        taken.update(best.matched.values())


def _best_placement(module: Sequence[Part], shapes: Shapes, taken: set[str]) -> Placement | None:
    best: Placement | None = None
    # On a tie, the first guess wins, and each plain guess comes before its mirror image. So a
    # symmetric module, which fits both ways, is never reported as mirrored.
    for rotation, shift, mirrored in _guesses(module, shapes, taken):
        placement = _score(module, shapes, taken, rotation, shift, mirrored)
        if best is None or len(placement.matched) > len(best.matched):
            best = placement
    return best


def _guesses(
    module: Sequence[Part], shapes: Shapes, taken: set[str]
) -> Iterator[tuple[np.ndarray, np.ndarray, bool]]:
    """Placements that put three anchor parts of the module on three same-shaped line parts.

    Many sets of three are tried, because the copy in the line may be edited: a part that moved
    gives a wrong guess, and the guess that puts the most parts in place wins. Three points can't
    tell a placement from its mirror image, so each set gives both.
    """
    choices = {part.path: [o for o in shapes.like(part) if o.path not in taken] for part in module}
    # Rare shapes give few guesses. Big ones are less likely to be a bolt that appears everywhere.
    usable = [part for part in module if choices[part.path]]
    usable.sort(key=lambda part: (len(choices[part.path]), -part.fingerprint.volume))
    centers = np.array([part.center for part in module])
    size = float(np.max(centers.max(axis=0) - centers.min(axis=0)))
    for a, b, c in _trios(usable[:ANCHORS], MIN_TRIANGLE * size**2):
        ab, ac, bc = (np.linalg.norm(p.center - q.center) for p, q in ((a, b), (a, c), (b, c)))
        for la in choices[a.path]:
            for lb in choices[b.path]:
                if abs(np.linalg.norm(la.center - lb.center) - ab) > NEAR_MM:
                    continue
                for lc in choices[c.path]:
                    fits = abs(np.linalg.norm(la.center - lc.center) - ac) <= NEAR_MM
                    if fits and abs(np.linalg.norm(lb.center - lc.center) - bc) <= NEAR_MM:
                        sources = [a.center, b.center, c.center]
                        targets = [la.center, lb.center, lc.center]
                        for mirrored in (False, True):
                            yield (*_fit(sources, targets, mirrored), mirrored)


def _trios(parts: Sequence[Part], min_area: float) -> Iterator[tuple[Part, Part, Part]]:
    """Sets of three parts that make a wide triangle, so each fixes a placement well."""
    for trio in itertools.combinations(parts, 3):
        a, b, c = (part.center for part in trio)
        if np.linalg.norm(np.cross(b - a, c - a)) / 2 > min_area:
            yield trio


def _score(
    module: Sequence[Part],
    shapes: Shapes,
    taken: set[str],
    rotation: np.ndarray,
    shift: np.ndarray,
    mirrored: bool,
) -> Placement:
    matched: dict[str, str] = {}
    used = set(taken)
    for part in module:
        other = shapes.at(rotation @ part.center + shift, part, used)
        if other is not None:
            matched[part.path] = other.path
            used.add(other.path)
    # Fit again on every matched part, which is more exact than three.
    if len(matched) >= 3:
        placed = [part for part in module if part.path in matched]
        sources = [part.center for part in placed]
        targets = [shapes.by_path[matched[part.path]].center for part in placed]
        rotation, shift = _fit(sources, targets, mirrored)
    unmatched = [part.path for part in module if part.path not in matched]
    return Placement(rotation, shift, mirrored, matched, unmatched)


def _fit(
    sources: Sequence[np.ndarray], targets: Sequence[np.ndarray], mirrored: bool
) -> tuple[np.ndarray, np.ndarray]:
    """The turn, or the mirror when `mirrored`, and the shift that best move `sources` onto
    `targets` (Kabsch)."""
    source, target = np.array(sources), np.array(targets)
    source_mid, target_mid = source.mean(axis=0), target.mean(axis=0)
    u, _, vt = np.linalg.svd((source - source_mid).T @ (target - target_mid))
    # Flip the last axis when needed, so the result is a turn, or a mirror image when asked.
    turn = 1.0 if np.linalg.det(vt.T @ u.T) >= 0 else -1.0
    rotation = vt.T @ np.diag([1.0, 1.0, -turn if mirrored else turn]) @ u.T
    return rotation, target_mid - rotation @ source_mid


def _cell(point: np.ndarray) -> tuple[int, int, int]:
    x, y, z = np.floor(point / NEAR_MM).astype(int)
    return int(x), int(y), int(z)


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="kinemate-find-module",
        description="Find where a module STEP sits inside a bigger STEP, such as a line, by shape.",
    )
    parser.add_argument("module", type=Path, help="the module's STEP file")
    parser.add_argument("line", type=Path, help="the STEP file that holds it")
    args = parser.parse_args()
    module = read_parts(args.module)
    line = read_parts(args.line)
    placements = find_module(module.parts, line.parts)
    print(json.dumps(report(module.parts, placements), indent=2))


def report(module: Sequence[Part], placements: Sequence[Placement]) -> dict:
    return {
        "moduleParts": len(module),
        "copies": [
            {
                "matched": len(placement.matched),
                "unmatched": placement.unmatched,
                "mirrored": placement.mirrored,
                "shift": [round(float(v), 2) for v in placement.shift],
                "rotation": [[round(float(v), 4) for v in row] for row in placement.rotation],
            }
            for placement in placements
        ],
    }
