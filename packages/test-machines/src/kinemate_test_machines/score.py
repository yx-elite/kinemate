"""Score an AI run: compare Claude's proposal with a test machine's truth file.

The test conveyor has 12 points: the 2 belt directions, the 3 stations, the pop-up, the 3
stoppers, the 2 drive pulleys, and the pallets riding on their belts. The cycle is checked too,
but outside the 12: it is a first draft the engineer changes, and the truth file has no times.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

# How far off a finding may be and still count, in mm. Belt tops and stations are placed by
# looking at boxes, so they get more room than a stroke, which Claude reads or is told.
PLACE = 30.0
STROKE = 5.0
# How close an axis must be to the truth's, as the cosine of the angle between them (about 8°).
ALONG = 0.99

AXES = {"X": (1.0, 0.0, 0.0), "Y": (0.0, 1.0, 0.0), "Z": (0.0, 0.0, 1.0)}


@dataclass(frozen=True)
class Point:
    name: str
    ok: bool
    why: str


def _axis(text: str) -> tuple[float, float, float]:
    """`+Y`, `-X` or `Z` as a unit vector."""
    sign = -1.0 if text.startswith("-") else 1.0
    return tuple(sign * c for c in AXES[text.lstrip("+-")])  # type: ignore[return-value]


def _unit(v: list[float]) -> tuple[float, float, float]:
    length = math.sqrt(sum(c * c for c in v))
    return tuple(c / length for c in v)  # type: ignore[return-value]


def _dot(a: tuple[float, ...], b: tuple[float, ...]) -> float:
    return sum(x * y for x, y in zip(a, b, strict=True))


class _Proposal:
    """A proposal with its part paths made relative to the truth file's root, and assemblies
    opened up into the parts inside them."""

    def __init__(self, proposal: dict[str, Any], truth: dict[str, Any]) -> None:
        self.truth = truth
        self.leaves = [p for paths in truth["groups"].values() for p in paths]
        self.belts = proposal["belts"]
        self.groups = proposal["groups"]
        self.stations = proposal["stations"]
        self.cycle = proposal["cycle"]

    def parts(self, finding: dict[str, Any]) -> set[str]:
        root = f"{self.truth['name']}/"
        found: set[str] = set()
        for path in finding["parts"]:
            inside = path.removeprefix(root)
            found |= {p for p in self.leaves if p == inside or p.startswith(f"{inside}/")}
        return found

    def belt_for(self, layer: dict[str, Any]) -> dict[str, Any] | None:
        """The belt whose top is nearest the layer's, if it is near enough."""
        near = [b for b in self.belts if abs(b["surface"] - layer["beltSurfaceY"]) <= PLACE]
        return min(near, key=lambda b: abs(b["surface"] - layer["beltSurfaceY"]), default=None)

    def group_with(self, parts: list[str]) -> dict[str, Any] | None:
        """The moving group holding most of these parts."""
        want = set(parts)
        best = max(self.groups, key=lambda g: len(self.parts(g) & want), default=None)
        return best if best is not None and self.parts(best) & want else None


def _same_parts(proposal: _Proposal, group: dict[str, Any], want: list[str]) -> str | None:
    """What is wrong with the group's parts, or None. Fasteners may come along."""
    have = proposal.parts(group)
    missing = set(want) - have
    extra = have - set(want) - set(proposal.truth["fasteners"])
    if missing:
        return f"misses {len(missing)} part(s), such as {sorted(missing)[0]}"
    if extra:
        return f"also moves {len(extra)} part(s) that don't, such as {sorted(extra)[0]}"
    return None


def _belts(proposal: _Proposal) -> list[Point]:
    points = []
    for layer in proposal.truth["layers"]:
        name = f"{layer['name'].capitalize()} belt runs {layer['direction']}"
        belt = proposal.belt_for(layer)
        if belt is None:
            points.append(Point(name, False, f"no belt with its top at {layer['beltSurfaceY']}"))
            continue
        along = _dot(_unit(belt["direction"]), _axis(layer["direction"]))
        ok = along >= ALONG
        points.append(Point(name, ok, f'"{belt["id"]}" runs {belt["direction"]}'))
    return points


def _stations(proposal: _Proposal) -> list[Point]:
    flow = "XYZ".index(proposal.truth["flowAxis"])
    points = []
    for station in proposal.truth["stations"]:
        name = f"Station {station['n']} at {station['palletX']}"
        near = [s for s in proposal.stations if abs(s["at"][flow] - station["palletX"]) <= PLACE]
        why = f'"{near[0]["name"]}" at {near[0]["at"]}' if near else "no station near"
        points.append(Point(name, bool(near), why))
    return points


def _slide(proposal: _Proposal, motion: dict[str, Any], name: str) -> Point:
    """A slide is right when it moves the right parts over the right span. The span is where the
    parts can be, measured from where the drawing shows them, so +Y from 0 and -Y from the top
    are the same slide."""
    want = proposal.truth["groups"][motion["group"]]
    group = proposal.group_with(want)
    if group is None:
        return Point(name, False, "no group moves these parts")
    wrong = _same_parts(proposal, group, want)
    if wrong:
        return Point(name, False, f'"{group["id"]}" {wrong}')
    if group["kind"] != "slide":
        return Point(name, False, f'"{group["id"]}" is a {group["kind"]}, not a slide')
    axis = _axis(motion["axis"])
    along = _dot(_unit(group["axis"]), axis)
    if abs(along) < ALONG:
        return Point(name, False, f'"{group["id"]}" slides along {group["axis"]}')
    stroke = motion["stroke"]
    drawn = {"up": stroke, "down": 0}.get(motion["modelledAt"], motion["modelledAt"])
    want_span = (-drawn, stroke - drawn)
    sign = 1 if along > 0 else -1
    span = sorted(sign * x for x in (-group["modelledAt"], group["travel"] - group["modelledAt"]))
    ok = all(abs(a - b) <= STROKE for a, b in zip(span, want_span, strict=True))
    why = f'"{group["id"]}" travel {group["travel"]}, drawn at {group["modelledAt"]}'
    return Point(name, ok, why)


def _turn(proposal: _Proposal, motion: dict[str, Any], name: str) -> Point:
    """A drive pulley is right when its shaft and pulleys turn alone, about the shaft's centre
    line. The other end's pulley turns too, but it is no point: the belt shows it."""
    drive = motion["drive"]
    group = proposal.group_with(drive["parts"])
    if group is None:
        return Point(name, False, "no group moves these parts")
    wrong = _same_parts(proposal, group, drive["parts"])
    if wrong:
        return Point(name, False, f'"{group["id"]}" {wrong}')
    if group["kind"] != "turn":
        return Point(name, False, f'"{group["id"]}" is a {group["kind"]}, not a turn')
    axis = _axis(motion["axis"])
    if abs(_dot(_unit(group["axis"]), axis)) < ALONG:
        return Point(name, False, f'"{group["id"]}" turns about {group["axis"]}')
    off = [o - a for o, a in zip(group["origin"], drive["at"], strict=True)]
    across = math.sqrt(max(0.0, sum(c * c for c in off) - _dot(tuple(off), axis) ** 2))
    why = f'"{group["id"]}" turns about {group["axis"]} through {group["origin"]}'
    return Point(name, across <= PLACE, why)


def _motions(proposal: _Proposal) -> list[Point]:
    names = {"popup": "Pop-up lifts", "pulleyTop": "Top drive pulley turns"}
    names["pulleyBottom"] = "Bottom drive pulley turns"
    points = []
    for motion in proposal.truth["motions"]:
        group = motion["group"]
        name = names.get(group, f"Stopper {group.removeprefix('stop')} rises")
        check = _slide if motion["type"] == "linear" else _turn
        points.append(check(proposal, motion, name))
    return points


def _pallets(proposal: _Proposal) -> Point:
    name = "Pallets ride on their belts"
    belts = {layer["name"]: proposal.belt_for(layer) for layer in proposal.truth["layers"]}
    for pallet in proposal.truth["pallets"]:
        belt = belts[pallet["layer"]]
        parts = [p for p in proposal.leaves if p.startswith(f"{pallet['path']}/")]
        rides = [
            g for g in proposal.groups if g["kind"] == "carried" and set(parts) <= proposal.parts(g)
        ]
        if not rides:
            return Point(name, False, f"{pallet['path']} rides on nothing")
        if belt is None or rides[0].get("on") != belt["id"]:
            return Point(name, False, f'{pallet["path"]} rides on "{rides[0].get("on")}"')
    return Point(name, True, f"{len(proposal.truth['pallets'])} pallets")


def score(proposal: dict[str, Any], truth: dict[str, Any]) -> list[Point]:
    """The 12 points of the test conveyor, each right or wrong, with why."""
    found = _Proposal(proposal, truth)
    return [*_belts(found), *_stations(found), *_motions(found), _pallets(found)]


def cycle_check(proposal: dict[str, Any], truth: dict[str, Any]) -> Point:
    """The draft cycle moves every slide and runs every belt the truth file names."""
    found = _Proposal(proposal, truth)
    moved = {s["group"] for s in found.cycle if s["do"] == "move"}
    run = {s["belt"] for s in found.cycle if s["do"] == "run"}
    left: list[str] = []
    for motion in truth["motions"]:
        group = found.group_with(truth["groups"][motion["group"]])
        if motion["type"] == "linear" and (group is None or group["id"] not in moved):
            left.append(motion["group"])
    for layer in truth["layers"]:
        belt = found.belt_for(layer)
        if belt is None or belt["id"] not in run:
            left.append(f"{layer['name']} belt")
    why = f"{len(found.cycle)} steps" + (f", leaves out {', '.join(left)}" if left else "")
    return Point("Cycle moves every slide and runs both belts", not left, why)


MEET = 2.0
"""How far off, in mm, the point where a lifter meets what it carries may be."""


def carry_check(proposal: dict[str, Any], truth: dict[str, Any]) -> list[Point]:
    """What the machine carries can change hands: each pallet is a carried group of its own,
    and a slide with free travel before it meets its pallet carries it from there."""
    found = _Proposal(proposal, truth)
    shared = []
    for group in found.groups:
        if group["kind"] != "carried":
            continue
        inside = [
            pallet["path"]
            for pallet in truth["pallets"]
            if any(p.startswith(f"{pallet['path']}/") for p in found.parts(group))
        ]
        if len(inside) > 1:
            shared.append(f'"{group["id"]}" holds {len(inside)} pallets')
    points = [
        Point(
            "Each pallet is its own carried group",
            not shared,
            ", ".join(shared) or f"{len(truth['pallets'])} pallets",
        )
    ]
    for motion in truth["motions"]:
        if "freeTravel" not in motion:
            continue
        name = f"{motion['group'].capitalize()} carries its pallet from where it meets it"
        group = found.group_with(truth["groups"][motion["group"]])
        meets = None if group is None else group.get("carries", {}).get("from")
        # A slide found upside down meets its pallet the same way from its other end.
        ok = meets is not None and abs(meets - motion["freeTravel"]) <= MEET
        why = "carries nothing" if meets is None else f"from {meets:g} mm"
        points.append(Point(name, ok, f"{why}, should be {motion['freeTravel']:g} mm"))
    return points


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="kinemate-score",
        description="Score a proposal against a test machine's truth file.",
    )
    parser.add_argument("proposal", type=Path)
    parser.add_argument("truth", type=Path)
    parser.add_argument("--json", action="store_true", help="print the points as JSON")
    args = parser.parse_args()
    proposal = json.loads(args.proposal.read_text(encoding="utf-8"))
    truth = json.loads(args.truth.read_text(encoding="utf-8"))
    points = score(proposal, truth)
    cycle = cycle_check(proposal, truth)
    carry = carry_check(proposal, truth)
    right = sum(p.ok for p in points)
    if args.json:
        rows = [p.__dict__ for p in points]
        more = {"cycle": cycle.__dict__, "carry": [p.__dict__ for p in carry]}
        print(json.dumps({"right": right, "of": len(points), "points": rows} | more))
    else:
        for p in [*points, cycle, *carry]:
            print(f"{'ok ' if p.ok else 'NO '} {p.name}: {p.why}")
        print(f"{right}/{len(points)}")
    sys.exit(0 if right == len(points) else 1)


if __name__ == "__main__":
    main()
