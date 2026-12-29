"""The cycle as the engineer sees it, Kinora's edits of single steps, and the engineer's approvals.

Kinora's draft is the module's newest proposal while the engineer hasn't taken it whole, else the
saved motion.json. A step edit makes a new proposal from it, which the helper saves like any other
hand-in, so it shows on the timeline as Kinora's draft. An approved step is the engineer's: Kinora
may move its start, but any other change, or taking it away, is refused unless the engineer allowed
that change (`ask_to_change_approved`). packages/schema/test/approval-problems.json holds the cases
`approval_problems` must pass. See docs/motion.md.
"""

from __future__ import annotations

import copy
import json
import re
from collections.abc import Collection
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from kinemate_worker.shapes import shape_problem

from .proposal import number, timing

ENGINEER_WHY = "Set by the engineer."
"""The reason a step of the engineer's carries in a draft, which needs one for every step."""


SAID_AT_ONCE = 45_000
"""How much of a long cycle one answer holds, in characters. AI programs refuse a much longer one:
Claude Code took 49,000 characters of a cycle and refused 181,000."""


class CycleError(Exception):
    """Something Kinora can read and act on, such as a step that isn't there."""


OWNER = {"move": "group", "run": "belt", "pass": "thing"}
"""The field that names what a step moves, runs or passes."""


def owner_of(step: dict[str, Any]) -> str | None:
    """What a step moves, runs or passes: a group or a belt by its id."""
    return step.get(OWNER[step["do"]])


def _changed_fields(approved: dict[str, Any], other: dict[str, Any]) -> list[str]:
    """What differs between an approved step and another version of it beyond its start. A
    draft's run that names no station keeps the step's own."""
    if approved["do"] != other["do"] or owner_of(approved) != owner_of(other):
        return ["what it moves"]
    fields: list[str] = []
    kind = approved["do"]
    if kind == "run":
        if "to" in other and approved.get("to") != other["to"]:
            fields.append('"to"')
    elif approved["to"] != other["to"]:
        fields.append('"to"')
    if kind == "pass" and approved.get("at") != other.get("at"):
        fields.append('"at"')
    if approved["time"] != other["time"]:
        fields.append('"time"')
    mine, theirs = approved.get("profile"), other.get("profile")
    if kind == "move" and None not in (mine, theirs) and not _same_profile(mine, theirs):
        fields.append('"profile"')
    return fields


def _same_profile(a: Any, b: Any) -> bool:
    if isinstance(a, str) or isinstance(b, str):
        return a == b
    return (a["speedUp"], a["slowDown"], a.get("soft", 0)) == (
        b["speedUp"],
        b["slowDown"],
        b.get("soft", 0),
    )


def same_beyond_start(a: dict[str, Any] | None, b: dict[str, Any] | None) -> bool:
    """Two versions of a step that differ at most in their start; two missing steps are alike."""
    if a is None or b is None:
        return a is b
    return not _changed_fields(a, b)


def _either(words: list[str]) -> str:
    return words[0] if len(words) < 2 else f"{', '.join(words[:-1])} or {words[-1]}"


SHAPE = ("axis", "origin", "travel")
"""What a slide or turn does that its approved steps count on: the way it goes, the point a turn
turns about, and how far. `SHAPE` in packages/schema's motion.ts."""

ASKED = ("to", "at", "time", "profile", *SHAPE)
"""What a question to change an approved step can ask about, in the order it is said."""


def _group_fields(approved: dict[str, Any] | None, other: dict[str, Any] | None) -> list[str]:
    """What changed, between a group an approved step moves and another version of it, that
    changes the step: its kind, or it is gone, or its axis, origin or travel."""
    if approved is None or approved["kind"] == "carried":
        return []
    if other is None or other["kind"] != approved["kind"]:
        return ["its group"]
    changed = [f'"{key}"' for key in SHAPE if approved.get(key) != other.get(key)]
    return [f"its group's {_either(changed)}"] if changed else []


def allowed_in(allowed: Collection[Any], steps: Collection[dict[str, Any]]) -> set[str]:
    """The approved `steps` that `allowed` lets Kinora change: each still approved as the engineer
    saw it when they said yes. A plain id, as older files have it, lets nothing through."""
    yes = {(one["id"], one["at"]) for one in allowed if isinstance(one, dict)}
    return {
        found["id"]
        for found in steps
        if "approved" in found and (found["id"], found["approved"]["at"]) in yes
    }


def approval_problems(
    steps: list[dict[str, Any]],
    cycle: list[dict[str, Any]],
    allowed: Collection[Any],
    saved_groups: list[dict[str, Any]],
    groups: list[dict[str, Any]],
) -> list[str]:
    """How a draft cycle and its `groups` break the approvals of the saved `steps` and the
    `saved_groups` they move, unless `allowed` lets them."""
    now = {found["id"]: found for found in cycle}
    was = {group["id"]: group for group in saved_groups}
    theirs = {group["id"]: group for group in groups}
    yes = allowed_in(allowed, steps)
    problems: list[str] = []
    for found in steps:
        if "approved" not in found or found["id"] in yes:
            continue
        named = f'Step "{found["id"]}" is approved by the engineer.'
        other = now.get(found["id"])
        if other is None:
            problems.append(f"{named} You can't remove it. Ask first with ask_to_change_approved.")
            continue
        fields = _changed_fields(found, other)
        if found["do"] == "move":
            fields += _group_fields(was.get(found["group"]), theirs.get(found["group"]))
        if fields:
            problems.append(
                f"{named} You may only move its start, not change {_either(fields)}. Ask first "
                "with ask_to_change_approved."
            )
    return problems


def _read(path: Path, shape: str | None = None) -> Any:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    if shape is not None and (problem := shape_problem(shape, data)) is not None:
        raise CycleError(f"{path.name} doesn't fit its shape ({problem}), so it can't be changed.")
    return data


def _newest_proposal(folder: Path) -> dict[str, Any] | None:
    """The module's newest saved proposal, by its number."""
    numbered = [
        (int(found.name[1:]), found)
        for found in (folder.iterdir() if folder.is_dir() else [])
        if re.fullmatch(r"p\d{3,}", found.name) and (found / "proposal.json").is_file()
    ]
    if not numbered:
        return None
    _, newest = max(numbered)
    return {"id": newest.name, **_read(newest / "proposal.json")}


def _current(request: dict[str, Any]) -> dict[str, Any]:
    """The module's current.json, or nothing for none and for a damaged one (see `CurrentFile`)."""
    try:
        current = _read(Path(request["motion"]).with_name("current.json")) or {}
    except ValueError:
        return {}
    machine = current.get("machine")
    if machine is None:
        return current
    motion = machine.get("motion", {}) if isinstance(machine, dict) else {}
    fits = motion is None or shape_problem("MotionFile", motion) is None
    return current if fits else {}


def _is_draft(proposal: dict[str, Any], current: dict[str, Any]) -> bool:
    """False for a proposal whose run started before the last restore or update, as `pastProposals`
    in packages/workspace says."""
    past = int(current.get("pastProposal", "p0")[1:])
    return int(proposal["id"][1:]) > past and proposal.get("mark") == current.get("mark")


def _cycle_step(step: dict[str, Any]) -> dict[str, Any]:
    """A saved step as a draft step: with a reason, and without what only the motion keeps."""
    kept = {key: step[key] for key in ("id", "do", "start", "time")}
    kept["why"] = step.get("why", ENGINEER_WHY)
    if step["do"] == "move":
        return kept | {"group": step["group"], "to": step["to"], "profile": step["profile"]}
    return kept | {key: step[key] for key in ("belt", "thing", "to", "at") if key in step}


def _things(found: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Every belt and group of a motion or a draft, and every copy of a carried thing, by id. A copy
    with no name of its own is named after its thing, as `carriedThings` in packages/schema does."""
    things = {thing["id"]: thing for thing in (*found["belts"], *found["groups"])}
    for group in found["groups"]:
        for n, one in enumerate(group.get("copies", []), start=1):
            things[one["id"]] = {"kind": "carried", "name": f"{group['name']} (copy {n})"} | one
    return things


@dataclass
class Cycle:
    """The cycle as the engineer sees it now: the saved motion, if any, and the draft to edit."""

    saved: dict[str, Any] | None
    draft: dict[str, Any] | None
    """A whole proposal: what moves and every step. None before anything was found."""
    waiting: bool
    """True when the draft is Kinora's and the engineer hasn't taken it whole."""
    allowances: dict[str, dict[str, Any]] = field(default_factory=dict)
    """The changes to approved steps the engineer allowed in this run, by step name: each
    `{"change", "at"}`, with the time of the approval they saw."""

    @property
    def approved(self) -> dict[str, dict[str, Any]]:
        """The saved steps the engineer approved, by name."""
        steps = self.saved["steps"] if self.saved else []
        return {found["id"]: found for found in steps if "approved" in found}

    def step(self, id: str) -> dict[str, Any]:
        steps = self.draft["cycle"] if self.draft else []
        found = next((found for found in steps if found["id"] == id), None)
        if found is None:
            names = ", ".join(found["id"] for found in steps) or "none"
            raise CycleError(f'There is no step "{id}". The steps are: {names}.')
        return found

    def allowed(self, proposal: dict[str, Any]) -> list[dict[str, str]]:
        """The approved steps `proposal` may change, each with the approval the engineer saw:
        exactly as they allowed in this run, or as an earlier draft already had them with their
        yes. A step or its group changed in any other way, or approved again since, is not."""
        now = {found["id"]: found for found in proposal["cycle"]}
        theirs = {group["id"]: group for group in proposal["groups"]}
        before = {found["id"]: found for found in self.draft["cycle"]} if self.draft else {}
        drafted = {group["id"]: group for group in self.draft["groups"]} if self.draft else {}
        saved = {group["id"]: group for group in self.saved["groups"]} if self.saved else {}
        earlier = (
            allowed_in(self.draft.get("allowed", []), self.approved.values())
            if self.draft
            else set()
        )
        found: list[dict[str, str]] = []
        for id, step in self.approved.items():
            group = step["group"] if step["do"] == "move" else ""
            mine = (now.get(id), theirs.get(group))
            if _same(mine, step, saved.get(group)):
                continue
            at = step["approved"]["at"]
            allowance = self.allowances.get(id)
            change = allowance["change"] if allowance and allowance["at"] == at else None
            if (
                change is not None
                and _same(mine, _changed(step, change), _changed_group(saved.get(group), change))
            ) or (
                id in earlier
                and _same(
                    (_with_profile(mine[0], step), mine[1]),
                    _with_profile(before.get(id), step),
                    drafted.get(group),
                )
            ):
                found.append({"id": id, "at": at})
        return found

    def summary(self) -> dict[str, Any]:
        """What the cycle tool tells Kinora."""
        if self.draft is None:
            return {"cycle": "None yet. Find what moves and hand in a proposal first.", "steps": []}
        names = {id: thing["name"] for id, thing in _things(self.draft).items()}
        times = timing(self.draft["cycle"])
        saved = {found["id"]: found for found in (self.saved["steps"] if self.saved else [])}
        steps = []
        for found in self.draft["cycle"]:
            row = {key: value for key, value in found.items() if key != "why"}
            owner = owner_of(found)
            row["name"] = names.get(owner, owner)
            if found["do"] == "move" and "profile" not in row and found["id"] in saved:
                row["profile"] = saved[found["id"]].get("profile", "smooth")
            row["starts"], row["ends"] = (round(t, 3) for t in times[found["id"]])
            was = saved.get(found["id"])
            kept = was is not None and same_beyond_start(was, found)
            row["approved"] = was.get("approved") if kept and was else None
            if not kept or was is None or was["start"] != found["start"]:
                row["waitsForTheEngineer"] = True
            steps.append(row)
        end = max((end for _, end in times.values()), default=0)
        groups = [
            {key: group[key] for key in ("id", "name", "kind", *ALL_HOLDS) if key in group}
            for group in self.draft["groups"]
        ]
        belts = [
            {key: belt[key] for key in ("id", "name", "on", "speed") if key in belt}
            for belt in self.draft["belts"]
        ]
        return {
            "belts": belts,
            "groups": groups,
            "cycle": "Your draft, waiting for the engineer"
            if self.waiting
            else "Saved by the engineer",
            "cycleTime": round(end, 3),
            "steps": steps,
            "approvedSteps": "The engineer approved these: move only their start, ask first "
            "with ask_to_change_approved for anything else."
            if self.approved
            else "None approved yet.",
        }


def said_check(check: str) -> str:
    """The helper's check, or the part of a very long one that leaves room for the steps: what is
    wrong comes first then, as those are the lines to act on."""
    room = SAID_AT_ONCE // 2
    if len(check) <= room:
        return check
    title, *lines = check.split("\n")
    lines.sort(key=lambda line: not line.startswith("- Wrong"))
    told = [title]
    for line in lines:
        room -= len(line) + 1
        if room < 0:
            break
        told.append(line)
    left = lines[len(told) - 1 :]
    wrong = sum(line.startswith("- Wrong") for line in left)
    told.append(f"{len(left)} more lines are left out here, {wrong} of them Wrong.")
    return "\n".join(told)


def said_cycle(summary: dict[str, Any], check: str | None, after: str) -> dict[str, Any]:
    """One answer of the cycle tool: the check first, as it matters most, then what moves and as
    many steps as fit, then where the next answer goes on. After a step it gives only the steps
    that follow it."""
    steps = summary["steps"]
    if after:
        at = next((at for at, step in enumerate(steps) if step["id"] == after), None)
        if at is None:
            raise CycleError(f'There is no step "{after}". Call cycle without `after`.')
        said: dict[str, Any] = {}
        steps = steps[at + 1 :]
    else:
        said = {} if check is None else {"check": said_check(check)}
        said |= {key: value for key, value in summary.items() if key != "steps"}
    # Room is kept for `goesOn` and the list around the steps.
    room = SAID_AT_ONCE - _length(said) - 200
    fits = 0
    for step in steps:
        room -= _length(step)
        if room < 0 and fits:
            break
        fits += 1
    said["steps"] = steps[:fits]
    if left := len(steps) - fits:
        last = steps[fits - 1]["id"]
        said["goesOn"] = f'{left} more steps: call cycle with `after` "{last}" for them.'
    return said


def _length(said: dict[str, Any]) -> int:
    """How many characters `said` takes in an answer."""
    return len(json.dumps(said, ensure_ascii=False, separators=(",", ":"))) + 1


def _changed(step: dict[str, Any], change: dict[str, Any]) -> dict[str, Any] | None:
    """A saved step with an allowed change made, or None for an allowed removal."""
    if change.get("remove"):
        return None
    return step | {key: value for key, value in change.items() if key in EDITABLE[1:]}


def _same(
    mine: tuple[dict[str, Any] | None, dict[str, Any] | None],
    step: dict[str, Any] | None,
    group: dict[str, Any] | None,
) -> bool:
    """Whether a proposal's step and the group it moves (`mine`) are `step` and `group`, beyond
    the step's start. A step that is gone from both counts on no group any more."""
    if step is None:
        return mine[0] is None
    return same_beyond_start(step, mine[0]) and not _group_fields(group, mine[1])


def _with_profile(draft: dict[str, Any] | None, step: dict[str, Any]) -> dict[str, Any] | None:
    """A draft's step with the saved `step`'s profile when it names none, as the helper keeps it,
    so two drafts compare by the profile each would really have."""
    if draft is None or "profile" in draft or "profile" not in step:
        return draft
    return draft | {"profile": step["profile"]}


def _changed_group(group: dict[str, Any] | None, change: dict[str, Any]) -> dict[str, Any] | None:
    """A saved group with the allowed change to its axis, origin or travel made."""
    if group is None:
        return None
    return group | {key: value for key, value in change.items() if key in SHAPE}


def never_fits(
    step: dict[str, Any], change: dict[str, Any], group: dict[str, Any] | None
) -> str | None:
    """Why the approved `step`, which moves `group`, can't have `change`, whatever else Kinora
    changes with it, or None. An Allow fixes only the step and its group's `SHAPE`. Kinora may still
    change when steps start, which turns spin, and which stations and holders there are, so what one
    of those can mend is no reason."""
    changed, moved = _changed(step, change), _changed_group(group, change)
    if changed is None:
        return None
    alone = {"belts": [], "groups": [moved] if moved else [], "stations": []}
    problem = shape_problem("Proposal", alone | {"cycle": [_cycle_step(changed)]})
    if problem is not None:
        return problem
    if moved and moved["kind"] == "slide" and changed["to"] > moved["travel"]:
        to, travel = number(changed["to"]), number(moved["travel"])
        return f'it would move "{moved["id"]}" to {to}, past its travel of {travel}.'
    if changed["do"] == "pass" and changed["to"] == changed["thing"]:
        return f'it would pass "{changed["thing"]}" to itself.'
    return None


def read_cycle(request: dict[str, Any], allowances: dict[str, dict[str, Any]]) -> Cycle:
    """The cycle as the engineer sees it now, read fresh: they may approve or edit mid-run."""
    if "motion" not in request or "proposals" not in request:
        raise CycleError("This run can't read the cycle.")
    current = _current(request)
    # A switch to another STEP file that isn't in the module's own files yet holds the motion.
    held = current.get("machine")
    saved = held["motion"] if held else _read(Path(request["motion"]), "MotionFile")
    newest = _newest_proposal(Path(request["proposals"]))
    # This run's own hand-in, which the helper may not have saved into the module yet.
    own = _read(Path(request["proposal"]))
    if own is not None and (newest is None or own != newest["proposal"]):
        return Cycle(saved, own, True, allowances)
    if (
        newest is not None
        and _is_draft(newest, current)
        and (saved is None or saved.get("fromProposal") != newest["id"])
    ):
        return Cycle(saved, newest["proposal"], True, allowances)
    if saved is not None:
        draft = {key: saved[key] for key in ("belts", "groups", "stations")}
        draft["cycle"] = [_cycle_step(found) for found in saved["steps"]]
        return Cycle(saved, draft, False, allowances)
    return Cycle(None, None, False, allowances)


EDITABLE = ("start", "time", "to", "profile", "at")


def change_steps(
    draft: dict[str, Any], changes: list[dict[str, Any]], cycle: Cycle
) -> dict[str, Any]:
    """The draft with fields of named steps changed. Each change names its `step` and says `why`."""
    changed = copy.deepcopy(draft)
    for change in changes:
        id = change.get("step")
        if not isinstance(id, str):
            raise CycleError('Each change names its step, such as {"step": "s2", "time": 0.4}.')
        cycle.step(id)
        found = next(found for found in changed["cycle"] if found["id"] == id)
        unknown = sorted(set(change) - {"step", "why", *EDITABLE})
        if unknown:
            raise CycleError(
                f'Step "{id}": "{unknown[0]}" can\'t be changed here. Change '
                f"{', '.join(EDITABLE)} and why, or remove the step and add a new one."
            )
        if not set(change) & set(EDITABLE):
            raise CycleError(f'Step "{id}": say what to change: {", ".join(EDITABLE)}.')
        if found["do"] != "move" and "profile" in change:
            raise CycleError(f'Step "{id}" is no move: it has no "profile".')
        if found["do"] != "pass" and "at" in change:
            raise CycleError(f'Step "{id}" is no pass: it has no "at".')
        found.update({key: change[key] for key in (*EDITABLE, "why") if key in change})
    return changed


def changed_steps(before: dict[str, Any], after: dict[str, Any]) -> list[dict[str, Any]]:
    """The steps `after` changes or adds to `before`, then those it takes away, as a change hands
    them in: {"id", "step"}, with None for a step taken away."""
    was = {found["id"]: found for found in before["cycle"]}
    now = {found["id"]: found for found in after["cycle"]}
    found = [{"id": id, "step": step} for id, step in now.items() if was.get(id) != step]
    return found + [{"id": id, "step": None} for id in was if id not in now]


HOLDS = {
    "slide": ("on", "carries", "startsAt", "pinnedTo"),
    "turn": ("on", "carries", "startsAt", "pinnedTo", "spins", "drivenBy"),
    "carried": ("on", "copies"),
    "belt": ("on", "speed"),
}
"""What change_group may change on each kind of group, and on a belt: what it is mounted on, and
`fields` in packages/schema's GroupHold."""
ALL_HOLDS = tuple(dict.fromkeys(key for keys in HOLDS.values() for key in keys))


def _kind(found: dict[str, Any]) -> str:
    return found.get("kind", "belt")


def _words(keys: tuple[str, ...]) -> str:
    return _either([f'"{key}"' for key in keys])


def change_group(draft: dict[str, Any], id: str, change: dict[str, Any]) -> dict[str, Any]:
    """The draft with fields of one group or belt changed, as change_group may; None clears one."""
    kind = next(
        (key for key in ("groups", "belts") if any(f["id"] == id for f in draft[key])), None
    )
    if kind is None:
        names = ", ".join(found["id"] for found in [*draft["groups"], *draft["belts"]]) or "none"
        raise CycleError(f'There is no group or belt "{id}". They are: {names}.')
    found = next(found for found in draft[kind] if found["id"] == id)
    fields = HOLDS[_kind(found)]
    if not change:
        raise CycleError(f"Say what to change: {_words(fields)}.")
    unknown = [key for key in change if key not in fields]
    if unknown:
        what = "a belt" if kind == "belts" else f"a {found['kind']} group"
        raise CycleError(
            f'"{id}" is {what}, so "{unknown[0]}" can\'t be changed on it. Change '
            f"{_words(fields)}, or hand in a whole new proposal."
        )
    changed = {key: value for key, value in found.items() if key not in change}
    changed |= {key: value for key, value in change.items() if value is not None}
    return draft | {kind: [changed if other is found else other for other in draft[kind]]}


def changed_groups(before: dict[str, Any], after: dict[str, Any]) -> list[dict[str, Any]]:
    """The groups and belts whose fields change_group may set `after` changes, as a change hands
    them in: their id, and those fields after, left out for none."""
    was = {found["id"]: found for found in [*before["groups"], *before["belts"]]}
    changed = []
    for found in [*after["groups"], *after["belts"]]:
        fields = HOLDS[_kind(found)]
        hold = {key: found[key] for key in fields if key in found}
        old = was.get(found["id"], {})
        if hold != {key: old[key] for key in fields if key in old}:
            changed.append({"id": found["id"], **hold})
    return changed


def add_step(draft: dict[str, Any], step: dict[str, Any]) -> dict[str, Any]:
    if any(found["id"] == step.get("id") for found in draft["cycle"]):
        raise CycleError(f'There is a step "{step["id"]}" already. Give the new step its own name.')
    return draft | {"cycle": [*draft["cycle"], step]}


def remove_step(draft: dict[str, Any], id: str, cycle: Cycle) -> dict[str, Any]:
    cycle.step(id)
    return draft | {"cycle": [found for found in draft["cycle"] if found["id"] != id]}


def approved_ask(
    step: dict[str, Any], change: dict[str, Any], motion: dict[str, Any], why: str
) -> dict[str, Any]:
    """What a question to change an approved step asks, as the ApprovedAsk shape: the step by the
    names on the timeline, each thing that would change, from what to what, and why. No changes
    mean the step would go. The helper says it in the engineer's language."""
    things = _things(motion)

    def name(id: str) -> str:
        return things.get(id, {}).get("name", id)

    def named(what: str, value: Any) -> Any:
        """What a pass goes to is a thing, so it is said by its name."""
        return name(value) if what == "to" and step["do"] == "pass" else value

    asked: dict[str, Any] = {"do": step["do"]}
    group = things.get(step.get("group"), {})
    if step["do"] == "run":
        asked["name"] = name(step["belt"])
    elif step["do"] == "pass":
        onto = things.get(step["to"], {}).get("kind") == "carried"
        asked |= {"name": name(step["thing"]), "onto": onto}
    else:
        asked |= {"name": name(step["group"]), "turns": group.get("kind") == "turn"}
    asked |= {key: named(key, step[key]) for key in ("to", "at") if key in step}
    changes = [
        {
            "what": what,
            "from": named(what, (group if what in SHAPE else step).get(what)),
            "to": named(what, change[what]),
        }
        for what in ASKED
        if what in change
    ]
    return {"step": asked, "changes": changes, "why": why}
