"""Score an AI run: compare Claude's proposal with a test machine's truth file.

The truth file's `kind` picks the checks. The test conveyor has 12 points: the 2 belt directions,
the 3 stations, the pop-up, the 3 stoppers, the 2 drive pulleys, and the pallets riding on their
belts. The test cell has 19: its 9 movers, 3 mounts, its belt on the outfeed lift, no other
belt, its carried things and their holders, the pusher's push, and the places where things stop.
The cycle is checked too, but outside the points: it is a first draft the engineer changes, and
the truth file has no times.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections.abc import Callable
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
        return self.belt_near(layer["beltSurfaceY"])

    def belt_near(self, surface: float) -> dict[str, Any] | None:
        """The belt whose top is nearest `surface`, if it is near enough."""
        near = [b for b in self.belts if abs(b["surface"] - surface) <= PLACE]
        return min(near, key=lambda b: abs(b["surface"] - surface), default=None)

    def group_with(self, parts: list[str]) -> dict[str, Any] | None:
        """The moving group holding most of these parts."""
        want = set(parts)
        best = max(self.groups, key=lambda g: len(self.parts(g) & want), default=None)
        return best if best is not None and self.parts(best) & want else None

    def riders(self, id: str) -> set[str]:
        """The parts of every mover mounted on the group `id`, directly or through another."""
        found: set[str] = set()
        on = {id}
        while True:
            more = {g["id"] for g in self.groups if g.get("on") in on} - on
            if not more:
                return found
            on |= more
            for group in self.groups:
                if group["id"] in more:
                    found |= self.parts(group)


def _same_parts(
    proposal: _Proposal, group: dict[str, Any], want: list[str], mounted: set[str] = frozenset()
) -> str | None:
    """What is wrong with the group's parts, or None. Fasteners may come along, or stay. A belt
    mounted on the group moves with it, so its parts count as the group's. They may also hold
    the parts of a mover mounted on the group (`mounted`), such as the belt's drive pulley. A
    part in a mover mounted on the group moves with it too, so it is not missed: an idler
    pulley found as a turn of its own on the lift."""
    have = proposal.parts(group)
    riding: set[str] = set()
    for belt in proposal.belts:
        if belt.get("on") == group["id"]:
            riding |= proposal.parts(belt)
    fasteners = set(proposal.truth["fasteners"])
    missing = set(want) - have - riding - proposal.riders(group["id"]) - fasteners
    extra = (have - set(want) - fasteners) | (riding - set(want) - mounted - fasteners)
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
    mounted = {
        p
        for m in proposal.truth["motions"]
        if m.get("on") == motion["group"]
        for p in proposal.truth["groups"][m["group"]]
    }
    wrong = _same_parts(proposal, group, want, mounted)
    if wrong:
        return Point(name, False, f'"{group["id"]}" {wrong}')
    if group["kind"] != "slide":
        return Point(name, False, f'"{group["id"]}" is a {group["kind"]}, not a slide')
    along = _dot(_unit(group["axis"]), _axis(motion["axis"]))
    if abs(along) < ALONG:
        return Point(name, False, f'"{group["id"]}" slides along {group["axis"]}')
    why = f'"{group["id"]}" travel {group["travel"]}, drawn at {group["modelledAt"]}'
    return Point(name, _reaches(group, motion["stroke"], motion["modelledAt"], along), why)


def _reaches(group: dict[str, Any], travel: float, drawn: float | str, along: float) -> bool:
    """The group reaches the same places as the truth, within `STROKE` mm or degrees, measured
    from where the drawing shows it. `along` is the cosine between its axis and the truth's."""
    drawn = {"up": travel, "down": 0}.get(drawn, drawn)  # type: ignore[arg-type]
    want_span = (-drawn, travel - drawn)
    sign = 1 if along > 0 else -1
    span = sorted(sign * x for x in (-group["modelledAt"], group["travel"] - group["modelledAt"]))
    return all(abs(a - b) <= STROKE for a, b in zip(span, want_span, strict=True))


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


def _across(a: list[float], b: list[float], axis: tuple[float, ...]) -> float:
    """How far apart two points are, leaving out the distance along `axis`."""
    off = tuple(x - y for x, y in zip(a, b, strict=True))
    return math.sqrt(max(0.0, _dot(off, off) - _dot(off, axis) ** 2))


def _cell_slide(proposal: _Proposal, motion: dict[str, Any]) -> Point:
    name = f"{motion['name']} slides {motion['stroke']:g} mm along {motion['axis']}"
    return _slide(proposal, motion, name)


def _cell_turn(proposal: _Proposal, motion: dict[str, Any]) -> Point:
    """A turn is right when it moves the right parts about the truth's axis, through its centre
    line within `PLACE`, and reaches the same angles as the truth."""
    name = f"{motion['name']} turns {motion['angle']:g} degrees about {motion['axis']}"
    want = proposal.truth["groups"][motion["group"]]
    group = proposal.group_with(want)
    if group is None:
        return Point(name, False, "no group moves these parts")
    wrong = _same_parts(proposal, group, want)
    if wrong:
        return Point(name, False, f'"{group["id"]}" {wrong}')
    if group["kind"] != "turn":
        return Point(name, False, f'"{group["id"]}" is a {group["kind"]}, not a turn')
    axis = _axis(motion["axis"])
    along = _dot(_unit(group["axis"]), axis)
    if abs(along) < ALONG:
        return Point(name, False, f'"{group["id"]}" turns about {group["axis"]}')
    if _across(group["origin"], motion["origin"], axis) > PLACE:
        return Point(name, False, f'"{group["id"]}" turns through {group["origin"]}')
    if group.get("spins"):
        return _index(proposal, group, motion["angle"] * (1 if along > 0 else -1), name)
    why = f'"{group["id"]}" travel {group["travel"]}, drawn at {group["modelledAt"]}'
    return Point(name, _reaches(group, motion["angle"], motion["modelledAt"], along), why)


def _index(proposal: _Proposal, group: dict[str, Any], angle: float, name: str) -> Point:
    """A table that spins has no end stop, so its travel says nothing: it is right when its moves
    in the cycle turn it on by one station, `angle` degrees about its own axis. Its last move in
    time says where it ends."""
    start = group.get("startsAt", group["modelledAt"])
    starts = _starts(proposal.cycle)
    moves = [s for s in proposal.cycle if s["do"] == "move" and s["group"] == group["id"]]
    ends = sorted(moves, key=lambda s: starts[s["id"]])[-1]["to"] if moves else start
    turned = ends - start
    why = f'"{group["id"]}" spins, and turns {turned:g} degrees each cycle'
    return Point(name, abs(turned - angle) <= STROKE, why)


def _mounts(proposal: _Proposal) -> list[Point]:
    """Each mover the truth mounts on another is mounted on the group that moves those parts.
    The jaws share one point, as both sit on the lift."""
    names = {m["group"]: m["name"] for m in proposal.truth["motions"]}
    by_base: dict[str, list[str]] = {}
    for motion in proposal.truth["motions"]:
        if "on" in motion:
            by_base.setdefault(motion["on"], []).append(motion["group"])
    points = []
    for base, riders in by_base.items():
        what = " and ".join(names[r] for r in riders)
        name = f"{what} {'is' if len(riders) == 1 else 'are'} mounted on the {names[base]}"
        under = proposal.group_with(proposal.truth["groups"][base])
        wrong = []
        for rider in riders:
            group = proposal.group_with(proposal.truth["groups"][rider])
            on = None if group is None else group.get("on")
            if group is None or under is None or on != under["id"]:
                wrong.append(
                    f'{names[rider]} is on "{on}"' if on else f"{names[rider]} is on nothing"
                )
        why = ", ".join(wrong) or f'on "{under["id"]}"'  # type: ignore[index]
        points.append(Point(name, not wrong, why))
    return points


def _cell_belts(proposal: _Proposal) -> list[Point]:
    """Each belt of the truth's is found, with its way and its top as drawn, and mounted on the
    group the truth mounts it on. No other belt is found."""
    points, found = [], []
    for want in proposal.truth["belts"]:
        name = f"{want['name']} runs {want['direction']} with its top at {want['surface']:g}"
        belt = proposal.belt_near(want["surface"])
        if belt is None:
            points.append(Point(name, False, f"no belt with its top at {want['surface']:g}"))
            continue
        found.append(belt["id"])
        along = _dot(_unit(belt["direction"]), _axis(want["direction"]))
        points.append(Point(name, along >= ALONG, f'"{belt["id"]}" runs {belt["direction"]}'))
    others = [b["id"] for b in proposal.belts if b["id"] not in found]
    why = f"also {', '.join(others)}" if others else f"{len(found)} belt(s)"
    points.append(Point("No other belt is invented", not others, why))
    names = {m["group"]: m["name"] for m in proposal.truth["motions"]}
    for want in proposal.truth["belts"]:
        if "on" not in want:
            continue
        name = f"{want['name']} is mounted on the {names[want['on']]}"
        belt = proposal.belt_near(want["surface"])
        under = proposal.group_with(proposal.truth["groups"][want["on"]])
        on = None if belt is None else belt.get("on")
        ok = belt is not None and under is not None and on == under["id"]
        points.append(Point(name, ok, f'on "{on}"' if on else "on nothing"))
    return points


def _thing_groups(proposal: _Proposal) -> dict[str, dict[str, Any] | None]:
    """Each carried thing of the truth's, and the carried group that holds all its parts."""
    found: dict[str, dict[str, Any] | None] = {}
    for thing in proposal.truth["carried"]:
        parts = set(proposal.truth["groups"][thing["group"]])
        holds = [
            g for g in proposal.groups if g["kind"] == "carried" and parts <= proposal.parts(g)
        ]
        found[thing["group"]] = holds[0] if holds else None
    return found


def _own_groups(proposal: _Proposal) -> Point:
    """Each housing and the cap is a carried group of its own."""
    things = [t["group"] for t in proposal.truth["carried"]]
    name = f"Each of the {len(things)} carried things is its own carried group"
    wrong = [f"{t} is in no carried group" for t, g in _thing_groups(proposal).items() if not g]
    for group in proposal.groups:
        if group["kind"] != "carried":
            continue
        have = proposal.parts(group)
        inside = [t for t in things if have & set(proposal.truth["groups"][t])]
        if len(inside) > 1:
            wrong.append(f'"{group["id"]}" holds {" and ".join(inside)}')
    return Point(name, not wrong, ", ".join(wrong) or ", ".join(things))


def _holders(proposal: _Proposal) -> Point:
    """Each carried thing starts on the mover the truth says, or on nothing that moves."""
    name = "Each carried thing starts on the right holder"
    wrong = []
    for thing, group in _thing_groups(proposal).items():
        if group is None:
            wrong.append(f"{thing} is in no carried group")
            continue
        held = next(t["heldBy"] for t in proposal.truth["carried"] if t["group"] == thing)
        holder = held and proposal.group_with(proposal.truth["groups"][held])
        want = holder["id"] if holder else None
        on = group.get("on")
        if (on if on != "ground" else None) != want:
            wrong.append(f'{thing} is on "{on}", should be on {held or "the ground"}')
    return Point(name, not wrong, ", ".join(wrong) or "housings on the table, cap on the ground")


def _pushes(proposal: _Proposal) -> list[Point]:
    """A mover that pushes carries from where it meets its part, and pushes, not lifts."""
    points = []
    for motion in proposal.truth["motions"]:
        if "freeTravel" not in motion:
            continue
        name = f"{motion['name']} {motion['carries']} its part from where it meets it"
        group = proposal.group_with(proposal.truth["groups"][motion["group"]])
        carries = (group or {}).get("carries")
        if carries is None:
            points.append(Point(name, False, "carries nothing"))
            continue
        way = carries.get("way", "lifts")
        ok = abs(carries["from"] - motion["freeTravel"]) <= MEET and way == motion["carries"]
        why = f"{way} from {carries['from']:g} mm"
        why += f", should be {motion['carries']} from {motion['freeTravel']:g} mm"
        points.append(Point(name, ok, why))
    return points


def _places(proposal: _Proposal) -> Point:
    """Every place where a carried thing stops has a station within `PLACE` of it, seen from
    above: how high a station is set doesn't count."""
    up = _axis(proposal.truth["up"])
    missed = [
        place["name"]
        for place in proposal.truth["places"]
        if not any(_across(s["at"], place["at"], up) <= PLACE for s in proposal.stations)
    ]
    names = ", ".join(p["name"] for p in proposal.truth["places"])
    why = f"none near {', '.join(missed)}" if missed else names
    return Point("Places where things stop are found", not missed, why)


def cell_score(proposal: dict[str, Any], truth: dict[str, Any]) -> list[Point]:
    """The 19 points of the test cell, each right or wrong, with why."""
    found = _Proposal(proposal, truth)
    movers = []
    for m in truth["motions"]:
        if m["type"] == "linear":
            movers.append(_cell_slide(found, m))
        elif "drive" in m:
            movers.append(_turn(found, m, f"{m['name']} turns about {m['axis']}"))
        else:
            movers.append(_cell_turn(found, m))
    return [
        *movers,
        *_mounts(found),
        *_cell_belts(found),
        _own_groups(found),
        _holders(found),
        *_pushes(found),
        _places(found),
    ]


def _starts(cycle: list[dict[str, Any]]) -> dict[str, float]:
    """When each step starts, in seconds from the start of the cycle."""
    steps = {s["id"]: s for s in cycle}
    starts: dict[str, float] = {}

    def start(id: str) -> float:
        if id not in starts:
            rule = steps[id]["start"]
            before = rule.get("after") or rule.get("with")
            at = 0.0 if before is None else start(before)
            if "after" in rule:
                at += steps[before]["time"]
            starts[id] = at + rule.get("wait", 0)
        return starts[id]

    for id in steps:
        start(id)
    return starts


def cell_cycle_check(proposal: dict[str, Any], truth: dict[str, Any]) -> Point:
    """The draft cycle moves every mover, passes the cap to the gripper and later to its housing,
    and moves the pusher past where it meets the part. Then the pushed part passes to the outfeed
    belt, and after that the outfeed lift moves and the belt runs, so the part leaves: in either
    order, since the drawing doesn't tell which comes first. A drive pulley needs no move: its
    belt turns it."""
    found = _Proposal(proposal, truth)
    ids = {}
    for motion in truth["motions"]:
        group = found.group_with(truth["groups"][motion["group"]])
        ids[motion["group"]] = None if group is None else group["id"]
    moved = {s["group"]: s for s in found.cycle if s["do"] == "move"}
    left = [
        m["group"] for m in truth["motions"] if "drive" not in m and ids[m["group"]] not in moved
    ]
    story = truth["cycle"]
    starts = _starts(found.cycle)
    things = _thing_groups(found)
    cap = (things[story["cap"]["thing"]] or {}).get("id")
    passes = [s for s in found.cycle if s["do"] == "pass" and s["thing"] == cap]
    gripper = {ids[g] for g in story["cap"]["gripper"]}
    taken = [starts[s["id"]] for s in passes if s["to"] in gripper]
    housing = (things[story["cap"]["endsOn"]] or {}).get("id")
    pressed = [starts[s["id"]] for s in passes if s["to"] == housing]
    if not taken:
        left.append("the cap passing to the gripper")
    elif not any(t > min(taken) for t in pressed):
        left.append(f"the cap passing to {story['cap']['endsOn']} after the gripper")
    pusher = next(m for m in truth["motions"] if m["group"] == "pusher")
    push = [
        s
        for s in found.cycle
        if s["do"] == "move" and s["group"] == ids["pusher"] and s["to"] > pusher["freeTravel"]
    ]
    if not push:
        left.append(f"the pusher pushing {story['pushed']} off")
    belt_truth = next(b for b in truth["belts"] if b["id"] == story["outfeed"]["belt"])
    belt = found.belt_near(belt_truth["surface"])
    pushed = (things[story["pushed"]] or {}).get("id")
    onto = [
        starts[s["id"]]
        for s in found.cycle
        if s["do"] == "pass" and s["thing"] == pushed and belt and s["to"] == belt["id"]
    ]
    lift = ids[story["outfeed"]["lift"]]
    lowers = [starts[s["id"]] for s in found.cycle if s["do"] == "move" and s["group"] == lift]
    runs = [
        starts[s["id"]]
        for s in found.cycle
        if s["do"] == "run" and belt and s["belt"] == belt["id"]
    ]
    lowered = [t for t in lowers if onto and t >= min(onto)]
    if not onto:
        left.append(f"{story['pushed']} passing to the outfeed belt")
    elif not lowered:
        left.append("the outfeed lift moving after the part is on its belt")
    elif not any(t >= min(onto) for t in runs):
        left.append("the outfeed belt running after the part is on it")
    why = f"{len(found.cycle)} steps" + (f", leaves out {', '.join(left)}" if left else "")
    name = "Cycle moves every mover, hands the cap on and sends the part out"
    return Point(name, not left, why)


@dataclass(frozen=True)
class Checks:
    """What a kind of machine is scored on: the points, the cycle, and the carry checks."""

    points: Callable[[dict[str, Any], dict[str, Any]], list[Point]]
    cycle: Callable[[dict[str, Any], dict[str, Any]], Point]
    carry: Callable[[dict[str, Any], dict[str, Any]], list[Point]]


CHECKS = {
    "conveyor": Checks(score, cycle_check, carry_check),
    "cell": Checks(cell_score, cell_cycle_check, lambda proposal, truth: []),
}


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
    if truth["kind"] not in CHECKS:
        sys.exit(f"kinemate-score can't score a {truth['kind']} machine yet.")
    checks = CHECKS[truth["kind"]]
    points = checks.points(proposal, truth)
    cycle = checks.cycle(proposal, truth)
    carry = checks.carry(proposal, truth)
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
