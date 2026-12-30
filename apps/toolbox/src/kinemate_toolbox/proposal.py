"""What Claude hands in: checked here, so Claude can fix a wrong proposal before the run ends.

The JSON Schema copy checks the shape. What doesn't fit together inside a proposal is checked by
`proposal_problems`, the same checks as `proposalProblems` in packages/schema, in the same words.
packages/schema/test/proposal-problems.json holds cases both must pass.
"""

from __future__ import annotations

import math
import re
from collections.abc import Collection
from typing import Any

from kinemate_worker.shapes import shape_problem

MOST = 10
"""The most problems one answer names, so a badly wrong proposal doesn't give a wall of text."""


ZERO = "has a direction of zero"
TOO_LONG = "speeding up and slowing down can't take more than the whole move"


def too_long(profile: object) -> bool:
    """Whether a move's own profile speeds up and slows down for longer than the move takes."""
    return isinstance(profile, dict) and profile["speedUp"] + profile["slowDown"] > 1


def _named(proposal: dict[str, Any], problem: str) -> str:
    """The name of what a shape `problem` is in, as its place in a long list says little."""
    found = re.search(r" at \['(belts|groups|cycle)', (\d+)", problem)
    thing = proposal[found[1]][int(found[2])] if found else None
    return f' ("{thing["id"]}")' if isinstance(thing, dict) and "id" in thing else ""


def check(proposal: dict[str, Any], paths: Collection[str]) -> list[str]:
    """Everything wrong with a proposal, in plain words, or nothing. `paths` are the part list's."""
    problem = shape_problem("Proposal", proposal)
    if problem is not None:
        return [f"It doesn't fit the shape: {problem}{_named(proposal, problem)}."]
    findings = [*proposal["belts"], *proposal["groups"]]
    # The checks of the shape that JSON Schema can't write.
    problems = [
        f'"{found["id"]}" {ZERO}.'
        for found in findings
        if any(key in found and not any(found[key]) for key in ("direction", "axis"))
    ]
    problems += [
        f'Step "{found["id"]}": {TOO_LONG}.'
        for found in proposal["cycle"]
        if too_long(found.get("profile"))
    ]
    problems += proposal_problems(proposal)
    problems += [
        f'"{found["id"]}" names "{path}", which is no path in the part list. Copy paths from '
        "the tools."
        for found in findings
        for path in found["parts"]
        if path not in paths
    ]
    return problems[:MOST]


GROUND = "ground"
"""Where a carried thing rests when nothing that moves holds it."""
AWAY = "away"
"""Where a carried thing is while it is out of the machine."""


def proposal_problems(proposal: dict[str, Any]) -> list[str]:
    """What doesn't fit together: a name used twice, a step, a mount or a carried group that
    points at nothing, a move past its travel, groups mounted or carried things held in a loop,
    steps that wait for each other in a loop, or two moves of one group at the same time."""
    problems: list[str] = []
    found_things = [*proposal["belts"], *proposal["groups"]]
    copies = [
        copy | {"of": group["id"]}
        for group in proposal["groups"]
        if group["kind"] == "carried"
        for copy in group.get("copies", [])
    ]
    found_things += copies
    seen_ids: set[str] = set()
    twice: dict[str, None] = {}
    for found in (*found_things, *proposal["cycle"]):
        id = found["id"]
        if id in seen_ids:
            twice[id] = None
        else:
            seen_ids.add(id)
    problems += [f'The name "{id}" is used twice.' for id in twice]
    problems += [
        f'The name "{found["id"]}" is reserved for a place of carried items. Choose another name.'
        for found in found_things
        if found["id"] in (GROUND, AWAY)
    ]
    belts = {belt["id"]: belt for belt in proposal["belts"]}
    movers = {g["id"]: g for g in proposal["groups"] if g["kind"] != "carried"}
    things = {g["id"] for g in proposal["groups"] if g["kind"] == "carried"}
    things |= {copy["id"] for copy in copies}
    stations = {station["name"] for station in proposal.get("stations", [])}

    def holds_things(on: str) -> bool:
        return on in belts or on in movers or on in things

    for group in proposal["groups"]:
        id, on = group["id"], group.get("on")
        if group["kind"] == "carried":
            if on == id:
                problems.append(f'"{id}" can\'t be held by itself.')
            elif on is not None and not holds_things(on):
                problems.append(
                    f'"{id}" rides on "{on}", which is not a belt, slide, turn or carried item.'
                )
            continue
        endless = group.get("spins") or "drivenBy" in group
        travel = number(group["travel"])
        if group["modelledAt"] > group["travel"]:
            drawn = number(group["modelledAt"])
            problems.append(f'"{id}" is drawn at {drawn}, past its travel of {travel}.')
        if "startsAt" in group and group["startsAt"] > group["travel"] and not endless:
            starts = number(group["startsAt"])
            problems.append(f'"{id}" starts at {starts}, past its travel of {travel}.')
        if "carries" in group and group["carries"]["from"] > group["travel"]:
            carries = number(group["carries"]["from"])
            problems.append(f'"{id}" carries from {carries}, past its travel of {travel}.')
        if on is not None and on not in movers:
            problems.append(f'"{id}" is mounted on "{on}", which is not a slide or turn.')
        if "drivenBy" in group:
            belt = belts.get(group["drivenBy"]["belt"])
            if belt is None:
                problems.append(
                    f'"{id}" turns with "{group["drivenBy"]["belt"]}", which is not a belt.'
                )
            elif "speed" not in belt:
                problems.append(
                    f'"{id}" turns with "{belt["id"]}", which has no speed. Give the belt a '
                    "speed in mm/s."
                )
    for copy in copies:
        if "stations" in proposal and copy["at"] not in stations:
            problems.append(
                f'The copy "{copy["id"]}" of "{copy["of"]}" stands at "{copy["at"]}", which is not '
                "a station."
            )
        if copy.get("on") == copy["id"]:
            problems.append(f'"{copy["id"]}" can\'t be held by itself.')
        elif copy.get("on") is not None and not holds_things(copy["on"]):
            problems.append(
                f'"{copy["id"]}" rides on "{copy["on"]}", which is not a belt, slide, turn or '
                "carried item."
            )
    for belt in proposal["belts"]:
        if belt.get("on") is not None and belt["on"] not in movers:
            problems.append(
                f'"{belt["id"]}" is mounted on "{belt["on"]}", which is not a slide or turn.'
            )
    mounted = _loop_in({id: group.get("on") for id, group in movers.items()})
    if mounted:
        problems.append(f"Groups are mounted on each other in a loop: {' → '.join(mounted)}.")
    starts_on = {g["id"]: g.get("on") for g in proposal["groups"] if g["kind"] == "carried"}
    starts_on |= {copy["id"]: copy.get("on", starts_on.get(copy["of"])) for copy in copies}
    holding = _loop_in({id: None if on == id else on for id, on in starts_on.items()})
    if holding:
        problems.append(f"Carried items hold each other in a loop: {' → '.join(holding)}.")
    if not mounted:
        moved = {found["group"] for found in proposal["cycle"] if found["do"] == "move"}
        problems += pin_problems(movers, moved)
    steps = {found["id"] for found in proposal["cycle"]}
    for found in proposal["cycle"]:
        name = f'Step "{found["id"]}"'
        if found["do"] == "run" and found["belt"] not in belts:
            problems.append(f'{name} runs "{found["belt"]}", which is not a belt.')
        if found["do"] == "run" and "to" in found and found["to"] not in stations:
            problems.append(f'{name} runs to "{found["to"]}", which is not a station.')
        if found["do"] == "move":
            group = movers.get(found["group"])
            most = None if group is None else group["travel"]
            if group is None:
                problems.append(f'{name} moves "{found["group"]}", which is not a slide or turn.')
            elif "drivenBy" in group:
                problems.append(
                    f'{name} moves "{group["id"]}", which turns with its belt and has no steps of '
                    "its own."
                )
            elif found["to"] > most and not group.get("spins"):
                problems.append(
                    f'{name} moves "{found["group"]}" to {number(found["to"])}, past its travel '
                    f"of {number(most)}."
                )
        if found["do"] == "pass":
            thing, to = found["thing"], found["to"]
            if thing not in things:
                problems.append(f'{name} passes "{thing}", which is not a carried item.')
            if to == thing:
                problems.append(f'{name} passes "{thing}" to itself.')
            elif to not in (GROUND, AWAY) and not holds_things(to):
                problems.append(
                    f'{name} passes "{thing}" to "{to}", which is not a belt, slide, turn or '
                    f'carried item, nor "{GROUND}" or "{AWAY}".'
                )
            if "at" in found and found["at"] not in stations:
                problems.append(
                    f'{name} puts "{thing}" at "{found["at"]}", which is not a station.'
                )
        before = waits_for(found["start"])
        if before is not None and before not in steps:
            problems.append(f'{name} waits for "{before}", which is not a step.')
    loop = _loop_in({found["id"]: waits_for(found["start"]) for found in proposal["cycle"]})
    if loop:
        problems.append(f"Steps wait for each other in a loop: {' → '.join(loop)}.")
    else:
        problems += _moves_at_once(proposal["cycle"])
    return problems


SAME_WAY = 0.01
"""How far from the same way two directions may be and still count as one, as the sine of the
angle: about half a degree."""


def _chain_of(movers: dict[str, dict[str, Any]], id: str) -> list[str]:
    """The slides and turns `id` is mounted on, itself first."""
    chain: list[str] = []
    at: str | None = id
    while at is not None and at in movers and at not in chain:
        chain.append(at)
        at = movers[at].get("on")
    return chain


def _up_to(chain: list[str], other: list[str]) -> list[str]:
    """The part of `chain` below where it meets `other`: all of it when they meet only at the
    ground."""
    meets = next((at for at, id in enumerate(chain) if id in other), None)
    return chain if meets is None else chain[:meets]


def _unit(v: list[float]) -> tuple[float, float, float]:
    length = math.hypot(*v) or 1
    return (v[0] / length, v[1] / length, v[2] / length)


def _quoted(ids: list[str]) -> str:
    return ", ".join(f'"{id}"' for id in ids)


def pin_problems(movers: dict[str, dict[str, Any]], moved: set[str]) -> list[str]:
    """What is wrong with each pin, as `pinLoops` in packages/schema says it: a pin joins a loop
    of three slides and turns that move in one plane, and steps move only one of them."""
    problems: list[str] = []
    loops: list[list[str]] = []
    for group in movers.values():
        if "pinnedTo" not in group:
            continue
        id, to = group["id"], group["pinnedTo"]["group"]
        if to == id:
            problems.append(f'"{id}" is pinned to itself.')
            continue
        if to not in movers:
            problems.append(f'"{id}" is pinned to "{to}", which is not a slide or turn.')
            continue
        one, other = _chain_of(movers, id), _chain_of(movers, to)
        joints = [*_up_to(one, other), *_up_to(other, one)]
        if len(joints) != 3:
            problems.append(
                f'"{id}" is pinned to "{to}" through {len(joints)} slides and turns '
                f"({_quoted(joints)}). A pin joins a loop of three, such as a cylinder's rod, "
                "its body and the lever it pushes."
            )
            continue
        turn = next((movers[j] for j in joints if movers[j]["kind"] == "turn"), None)
        if turn is None:
            problems.append(
                f'The loop pinned at "{id}" has no turn. It needs one, such as a lever.'
            )
            continue
        n = _unit(turn["axis"])

        def flat(joint: dict[str, Any], n: tuple[float, float, float] = n) -> bool:
            a = _unit(joint["axis"])
            if joint["kind"] == "turn":
                across = (
                    a[1] * n[2] - a[2] * n[1],
                    a[2] * n[0] - a[0] * n[2],
                    a[0] * n[1] - a[1] * n[0],
                )
                return math.hypot(*across) <= SAME_WAY
            return abs(a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) <= SAME_WAY

        if not all(flat(movers[j]) for j in joints):
            problems.append(
                f'The loop pinned at "{id}" doesn\'t move in one plane: its turns need one axis, '
                "and its slides must move across it."
            )
            continue
        drivers = [
            j for j in joints if j in moved or "startsAt" in movers[j] or "drivenBy" in movers[j]
        ]
        if len(drivers) > 1:
            problems.append(
                f'In the loop pinned at "{id}", only one group may have steps or a start of its '
                f"own, but {_quoted(drivers)} do. The pin moves the others."
            )
            continue
        loops.append(joints)
    seen: set[str] = set()
    for joint in (j for joints in loops for j in joints):
        if joint in seen:
            problems.append(
                f'"{joint}" is in two pinned loops. A slide or turn can be in one only.'
            )
        seen.add(joint)
    return problems


AT_ONCE = 1e-9
"""A little time, in seconds, so a move that starts as another ends doesn't count as at the same
time."""


def _moves_at_once(cycle: list[dict[str, Any]]) -> list[str]:
    """Two moves of one group at the same time, in the cycle's order: the group can't go two ways
    at once. Other groups may move together."""
    times = timing(cycle)
    by_group: dict[str, list[tuple[float, int, float, str]]] = {}
    for order, found in enumerate(cycle):
        if found["do"] != "move":
            continue
        start, end = times[found["id"]]
        by_group.setdefault(found["group"], []).append((start, order, end, found["id"]))
    pairs: list[tuple[int, int, str, str, str]] = []
    for group, moves in by_group.items():
        if len(moves) < 2:
            continue
        moves.sort()
        active: list[tuple[float, int, float, str]] = []
        for current in moves:
            start, order, end, _ = current
            active = [prev for prev in active if start < prev[2] - AT_ONCE]
            for prev in active:
                if prev[0] < end - AT_ONCE:
                    first, second = (prev, current) if prev[1] < order else (current, prev)
                    pairs.append((first[1], second[1], first[3], second[3], group))
            active.append(current)
    pairs.sort()
    return [
        f'Steps "{one}" and "{other}" both move "{group}" at the same time. Start one '
        "after the other ends."
        for _, _, one, other, group in pairs
    ]


def timing(cycle: list[dict[str, Any]]) -> dict[str, tuple[float, float]]:
    """When each step starts and ends, as `timing` in packages/schema works it out."""
    by_id = {found["id"]: found for found in cycle}
    times: dict[str, tuple[float, float]] = {}
    for first in by_id:
        # The steps it waits for, back to one that is known. A big cycle can wait a thousand deep,
        # too deep for a function that calls itself.
        chain: dict[str, None] = {}
        at: str | None = first
        while at in by_id and at not in times and at not in chain:
            chain[at] = None
            at = waits_for(by_id[at]["start"])
        for id in reversed(chain):
            start = by_id[id]["start"]
            wait = start.get("wait", 0)
            before = times.get(waits_for(start) or "")
            begins = wait if "first" in start else 0
            if before is not None:
                begins = (before[1] if "after" in start else before[0]) + wait
            times[id] = (begins, begins + by_id[id]["time"])
    return times


def waits_for(start: dict[str, Any]) -> str | None:
    """The step a start waits for, or None for one at the start of the cycle."""
    return start.get("after", start.get("with"))


def _loop_in(before: dict[str, str | None]) -> list[str] | None:
    """A loop in `before`, which gives what each name points at, as the names around it."""
    safe: set[str] = set()
    for first in before:
        if first in safe:
            continue
        seen: list[str] = []
        index: dict[str, int] = {}
        at: str | None = first
        while at is not None and at not in safe:
            if at in index:
                return [*seen[index[at] :], at]
            index[at] = len(seen)
            seen.append(at)
            at = before.get(at)
        safe.update(seen)
    return None


def number(value: float) -> str:
    """A number as JavaScript writes it: 30, not 30.0."""
    return str(int(value)) if float(value).is_integer() else str(value)
