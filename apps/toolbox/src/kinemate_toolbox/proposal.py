"""What Claude hands in: checked here, so Claude can fix a wrong proposal before the run ends.

The JSON Schema copy checks the shape. What doesn't fit together inside a proposal is checked by
`proposal_problems`, the same checks as `proposalProblems` in packages/schema, in the same words.
packages/schema/test/proposal-problems.json holds cases both must pass.
"""

from __future__ import annotations

from collections.abc import Collection
from typing import Any

from kinemate_worker.shapes import shape_problem

MOST = 10
"""The most problems one answer names, so a badly wrong proposal doesn't give a wall of text."""


def check(proposal: dict[str, Any], paths: Collection[str]) -> list[str]:
    """Everything wrong with a proposal, in plain words, or nothing. `paths` are the part list's."""
    problem = shape_problem("Proposal", proposal)
    if problem is not None:
        return [f"It doesn't fit the shape: {problem}."]
    findings = [*proposal["belts"], *proposal["groups"]]
    # The checks of the shape that JSON Schema can't write.
    problems = [
        f'"{found["id"]}" has a direction of zero.'
        for found in findings
        if any(key in found and not any(found[key]) for key in ("direction", "axis"))
    ]
    problems += [
        f'Step "{found["id"]}": speeding up and slowing down can\'t take more than the whole move.'
        for found in proposal["cycle"]
        if isinstance(found.get("profile"), dict)
        and found["profile"]["speedUp"] + found["profile"]["slowDown"] > 1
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


def proposal_problems(proposal: dict[str, Any]) -> list[str]:
    """What doesn't fit together: a name used twice, a step or a carried group that points at
    nothing, a move past its travel, or steps that wait for each other in a loop."""
    problems: list[str] = []
    ids = [found["id"] for found in [*proposal["belts"], *proposal["groups"], *proposal["cycle"]]]
    twice = dict.fromkeys(id for at, id in enumerate(ids) if id in ids[:at])
    problems += [f'The name "{id}" is used twice.' for id in twice]
    belts = {belt["id"] for belt in proposal["belts"]}
    travel = {g["id"]: g["travel"] for g in proposal["groups"] if g["kind"] != "carried"}
    for group in proposal["groups"]:
        if group["kind"] == "carried" and group["on"] not in belts:
            problems.append(f'"{group["id"]}" rides on "{group["on"]}", which is no belt.')
        if group["kind"] != "carried" and group["modelledAt"] > group["travel"]:
            problems.append(
                f'"{group["id"]}" is drawn at {_number(group["modelledAt"])}, past its travel of '
                f"{_number(group['travel'])}."
            )
    steps = {found["id"] for found in proposal["cycle"]}
    for found in proposal["cycle"]:
        name = f'Step "{found["id"]}"'
        if found["do"] == "run" and found["belt"] not in belts:
            problems.append(f'{name} runs "{found["belt"]}", which is no belt.')
        if found["do"] == "move":
            most = travel.get(found["group"])
            if most is None:
                problems.append(f'{name} moves "{found["group"]}", which is no slide or turn.')
            elif found["to"] > most:
                problems.append(
                    f'{name} moves "{found["group"]}" to {_number(found["to"])}, past its travel '
                    f"of {_number(most)}."
                )
        before = _waits_for(found["start"])
        if before is not None and before not in steps:
            problems.append(f'{name} waits for "{before}", which is no step.')
    loop = _waiting_loop(proposal["cycle"])
    if loop:
        problems.append(f"Steps wait for each other in a loop: {' → '.join(loop)}.")
    return problems


def _waits_for(start: dict[str, Any]) -> str | None:
    return start.get("after", start.get("with"))


def _waiting_loop(cycle: list[dict[str, Any]]) -> list[str] | None:
    before = {found["id"]: _waits_for(found["start"]) for found in cycle}
    for first in before:
        seen: list[str] = []
        at: str | None = first
        while at is not None:
            if at in seen:
                return [*seen[seen.index(at) :], at]
            seen.append(at)
            at = before.get(at)
    return None


def _number(value: float) -> str:
    """A number as JavaScript writes it: 30, not 30.0."""
    return str(int(value)) if float(value).is_integer() else str(value)
