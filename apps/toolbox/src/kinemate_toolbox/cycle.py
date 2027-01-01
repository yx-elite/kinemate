"""The cycle as the engineer sees it, Kinora's edits of single steps, and the engineer's approvals.

Kinora's draft is the module's newest proposal while the engineer hasn't taken it whole, else the
saved motion.json. A step edit makes a new proposal from it, which the helper saves like any other
hand-in, so it shows on the timeline as Kinora's draft. An approved step is the engineer's: Kinora
may move its start, but any other change, or taking it away, is refused unless the engineer allowed
that change (`ask_to_change_approved`). packages/schema/test/approval-problems.json holds the cases
`approval_problems` must pass. See docs/motion.md.
"""

from __future__ import annotations

import json
import re
from collections.abc import Collection
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from kinemate_worker.shapes import shape_problem

from .proposal import number, timing, waits_for

ENGINEER_WHY = "Set by the engineer."
"""The reason a step of the engineer's carries in a draft, which needs one for every step."""


SAID_AT_ONCE = 45_000
"""How much of a long cycle one answer holds, in characters. AI programs refuse a much longer one:
Claude Code took 49,000 characters of a cycle and refused 181,000."""


class CycleError(Exception):
    """Something Kinora can read and act on, such as a step that isn't there."""


class MissingError(CycleError):
    """It names a step, group or belt that isn't there."""


NAMES_AT_ONCE = 40
"""How many names an answer lists: a big cycle has a thousand steps."""


def names_of(names: Collection[str]) -> str:
    """The first of `names`, and how many more there are."""
    told = ", ".join([*names][:NAMES_AT_ONCE]) or "none"
    left = len(names) - NAMES_AT_ONCE
    return told if left <= 0 else f"{told} and {left} more"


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


def _and(fields: list[str]) -> str:
    named = [f'"{field}"' for field in fields]
    return named[0] if len(named) < 2 else f"{', '.join(named[:-1])} and {named[-1]}"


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


FIRST_CYCLE = "c1"
"""The cycle a module starts with, as `FIRST_CYCLE` in packages/schema."""


def _cycle_of(saved: dict[str, Any] | None, id: str) -> dict[str, Any] | None:
    """Cycle `id` of a motion.json as a motion of its own, as `cycleOf` in packages/schema gives
    it: what moves is shared by all of them."""
    if id == FIRST_CYCLE and (saved is None or saved["format"] == 1):
        return saved
    found = next((one for one in (saved or {}).get("cycles", []) if one["id"] == id), None)
    if saved is None or found is None:
        raise CycleError("The engineer deleted the cycle this chat is about. Tell them, and stop.")
    own = {key: found[key] for key in ("fromProposal", "steps", "target") if key in found}
    return {key: saved[key] for key in ("belts", "groups", "stations")} | {"format": 1} | own


def _newest_proposal(folder: Path, cycle: str) -> dict[str, Any] | None:
    """The module's newest saved proposal for `cycle`, by its number."""
    numbered = [
        (int(found.name[1:]), found)
        for found in (folder.iterdir() if folder.is_dir() else [])
        if re.fullmatch(r"p\d{3,}", found.name) and (found / "proposal.json").is_file()
    ]
    for _, found in sorted(numbered, reverse=True):
        proposal = _read(found / "proposal.json")
        if proposal.get("cycle", FIRST_CYCLE) == cycle:
            return {"id": found.name, **proposal}
    return None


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
    fits = motion is None or shape_problem("SavedMotion", motion) is None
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


def things_in(found: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Every belt and group of a motion or a draft, and every copy of a carried thing, by id. A copy
    with no name of its own is named after its thing, as `carriedThings` in packages/schema does."""
    things = {thing["id"]: thing for thing in (*found["belts"], *found["groups"])}
    for group in found["groups"]:
        for n, one in enumerate(group.get("copies", []), start=1):
            things[one["id"]] = {"kind": "carried", "name": f"{group['name']} (copy {n})"} | one
    return things


def _moves(step: dict[str, Any]) -> list[str]:
    """Everything a step names that moves: its own thing, and who a pass hands it to."""
    return [step[key] for key in (*OWNER.values(), "to") if isinstance(step.get(key), str)]


def _moving(things: dict[str, dict[str, Any]], steps: list[dict[str, Any]]) -> set[str]:
    """The ids of all that `steps` move, to the end of each chain: what rides on it or is mounted on
    it, a pulley its belt turns, what it is pinned to, and all a lift can take, as `neededBy` in
    packages/schema follows them."""
    moving = {id for step in steps for id in _moves(step)} & set(things)
    while True:
        takes = any("carries" in things[id] for id in moving)
        pins = {things[id]["pinnedTo"]["group"] for id in moving if "pinnedTo" in things[id]}
        more = {
            id
            for id, thing in things.items()
            if (takes and _kind(thing) == "carried")
            or thing.get("on") in moving
            or thing.get("pinnedTo", {}).get("group") in moving
            or thing.get("drivenBy", {}).get("belt") in moving
        } | (pins & set(things))
        if more <= moving:
            return moving
        moving |= more


def _within(part: str, other: str) -> bool:
    return part == other or part.startswith(f"{other}/")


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
    others: list[list[dict[str, Any]]] = field(default_factory=list)
    """The steps of each other cycle of the machine, which move the same belts and groups."""

    @property
    def approved(self) -> dict[str, dict[str, Any]]:
        """The saved steps the engineer approved, by name."""
        steps = self.saved["steps"] if self.saved else []
        return {found["id"]: found for found in steps if "approved" in found}

    def step(self, id: str) -> dict[str, Any]:
        steps = self.draft["cycle"] if self.draft else []
        found = next((found for found in steps if found["id"] == id), None)
        if found is None:
            names = names_of([found["id"] for found in steps])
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

    def sharing_problems(self, proposal: dict[str, Any]) -> list[str]:
        """What of `proposal` breaks another cycle: a belt, a group or a carried thing that moves in
        it and is another kind now, or whose parts move under another id. One that is only left
        out stays, as `keepNeeded` in packages/schema keeps it."""
        was, now = things_in(self.saved) if self.saved else {}, things_in(proposal)
        taken = [part for thing in now.values() for part in thing.get("parts", [])]
        moved = {id for steps in self.others for id in _moving(was, steps)}
        problems: list[str] = []
        for id in sorted(moved):
            thing, other = was[id], now.get(id)
            named = f'"{id}" ({thing["name"]}) also moves in another cycle of this machine.'
            if other is not None and _kind(other) != _kind(thing):
                problems.append(f"{named} It must stay a {_kind(thing)}.")
            elif other is None and any(
                _within(a, b) or _within(b, a) for a in thing.get("parts", []) for b in taken
            ):
                problems.append(f"{named} Keep its id for its parts.")
        return problems

    def summary(self) -> dict[str, Any]:
        """What the cycle tool tells Kinora."""
        if self.draft is None:
            return {"cycle": "None yet. Find what moves and hand in a proposal first.", "steps": []}
        names = {id: thing["name"] for id, thing in things_in(self.draft).items()}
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
    file = held["motion"] if held else _read(Path(request["motion"]), "SavedMotion")
    here = request.get("cycle", FIRST_CYCLE)
    saved = _cycle_of(file, here)
    others = [one["steps"] for one in (file or {}).get("cycles", []) if one["id"] != here]
    newest = _newest_proposal(Path(request["proposals"]), here)
    # This run's own hand-in, which the helper may not have saved into the module yet.
    own = _read(Path(request["proposal"]))
    if own is not None and (newest is None or own != newest["proposal"]):
        return Cycle(saved, own, True, allowances, others)
    if (
        newest is not None
        and _is_draft(newest, current)
        and (saved is None or saved.get("fromProposal") != newest["id"])
    ):
        return Cycle(saved, newest["proposal"], True, allowances, others)
    if saved is not None:
        draft = {key: saved[key] for key in ("belts", "groups", "stations")}
        draft["cycle"] = [_cycle_step(found) for found in saved["steps"]]
        return Cycle(saved, draft, False, allowances, others)
    return Cycle(None, None, False, allowances)


EDITABLE = ("start", "time", "to", "profile", "at")


def names_nothing(draft: dict[str, Any]) -> bool:
    """Whether a step of `draft` waits for a step, or moves a thing, that isn't there. The steps may
    be of any shape still."""
    steps, things = {step.get("id") for step in draft["cycle"]}, set(things_in(draft))
    for step in draft["cycle"]:
        start = step.get("start")
        before = waits_for(start) if isinstance(start, dict) else None
        moved = {step[key] for key in OWNER.values() if isinstance(step.get(key), str)}
        if (before is not None and before not in steps) or not moved <= things:
            return True
    return False


def with_fields(step: dict[str, Any], change: dict[str, Any]) -> dict[str, Any]:
    """`step` with the fields of `change` set, which may also say `why`."""
    id = step["id"]
    unknown = sorted(set(change) - {"step", "why", *EDITABLE})
    if unknown:
        raise CycleError(
            f'Step "{id}": "{unknown[0]}" can\'t be changed here. Change '
            f"{', '.join(EDITABLE)} and why, or remove the step and add a new one."
        )
    if step["do"] != "move" and "profile" in change:
        raise CycleError(f'Step "{id}" is no move: it has no "profile".')
    if step["do"] != "pass" and "at" in change:
        raise CycleError(f'Step "{id}" is no pass: it has no "at".')
    return step | {key: change[key] for key in (*EDITABLE, "why") if key in change}


def change_steps(draft: dict[str, Any], changes: list[dict[str, Any]]) -> dict[str, Any]:
    """The draft with fields of named steps changed. Each change names its `step` and says `why`."""
    steps = {found["id"]: found for found in draft["cycle"]}
    for change in changes:
        id = change.get("step")
        if not isinstance(id, str):
            raise CycleError('Each change names its step, such as {"step": "s2", "time": 0.4}.')
        if id not in steps:
            raise MissingError(f'There is no step "{id}". The steps are: {names_of(steps)}.')
        steps[id] = with_fields(steps[id], change)
        if not set(change) & set(EDITABLE):
            raise CycleError(f'Step "{id}": say what to change: {", ".join(EDITABLE)}.')
    return draft | {"cycle": [*steps.values()]}


def add_steps(draft: dict[str, Any], steps: list[dict[str, Any]]) -> dict[str, Any]:
    """The draft with `steps` at the end of its cycle, each with a name of its own."""
    taken = {found["id"] for found in draft["cycle"]}
    for step in steps:
        if step.get("id") in taken:
            raise CycleError(
                f'There is a step "{step["id"]}" already. Give the new step its own name.'
            )
        taken.add(step.get("id"))
    return draft | {"cycle": [*draft["cycle"], *steps]}


FOUND = ("belts", "groups", "stations")
"""What a draft finds, beside its cycle."""


def _key(kind: str) -> str:
    """The field that names a belt, a group or a step, and a station."""
    return "name" if kind == "stations" else "id"


def put(draft: dict[str, Any], kind: str, things: list[dict[str, Any]]) -> dict[str, Any]:
    """The draft with `things` in its belts, groups or stations: a new one whole, and only the
    given fields of one that is there, where None clears one."""
    key = _key(kind)
    rows = {found[key]: found for found in draft[kind]}
    for thing in things:
        name = thing.get(key)
        if name not in rows and ("at" if kind == "stations" else "parts") not in thing:
            raise MissingError(
                f'There is no "{name}" in the {kind}. They are: {names_of(rows)}. To add one, give '
                "all its fields, as in submit_proposal."
            )
        whole = rows.get(name, {}) | thing
        rows[name] = {field: value for field, value in whole.items() if value is not None}
    return draft | {kind: [*rows.values()]}


def remove(draft: dict[str, Any], ids: list[str]) -> dict[str, Any]:
    """The draft without the steps, groups and belts `ids` name."""
    known = {found["id"] for kind in ("cycle", "groups", "belts") for found in draft[kind]}
    if gone := [id for id in ids if id not in known]:
        raise MissingError(f'There is no step "{gone[0]}", nor a group or belt with that name.')
    return draft | {
        kind: [found for found in draft[kind] if found["id"] not in ids]
        for kind in ("cycle", "groups", "belts")
    }


@dataclass
class Merged:
    """What Kinora built, on the cycle as it is now."""

    draft: dict[str, Any]
    basis: dict[str, Any]
    """The cycle that `draft` goes on from: `now`, but for what both sides added under one name."""
    clashes: list[str]
    """Where both sides changed the same thing. `draft` has the engineer's version of it."""


LABEL = {"belts": "Belt", "groups": "Group", "stations": "Station", "cycle": "Step"}


def _what_it_is(kind: str, row: dict[str, Any]) -> Any:
    """What a row is about. A step that moves another group now is another step, and its time and
    place say nothing about the one before."""
    return (row["do"], owner_of(row)) if kind == "cycle" else row.get("kind")


def _merged_fields(
    was: dict[str, Any], mine: dict[str, Any], theirs: dict[str, Any]
) -> tuple[dict[str, Any], list[str]]:
    """The engineer's row with the fields Kinora changed, and the fields both changed, which stay
    the engineer's. A reason never clashes: it goes with the change it is for."""
    row, both = dict(theirs), []
    for key in dict.fromkeys((*was, *mine, *theirs)):
        # None for a field that isn't there: no row holds one that is null.
        old, new, now = was.get(key), mine.get(key), theirs.get(key)
        if new in (old, now):
            continue
        if now != old and key != "why":
            both.append(key)
        elif new is None:
            row.pop(key, None)
        else:
            row[key] = new
    return row, both


def onto(now: dict[str, Any], before: dict[str, Any], after: dict[str, Any]) -> Merged:
    """Everything that made `after` from `before`, done to `now`, field by field, so what the
    engineer changed while Kinora built its change stays. Where both changed the same field, or one
    removed what the other changed, the engineer's version stays and Kinora is told. Where both
    added something with the same name, both wait until Kinora gives its own another one."""
    draft, basis, clashes = dict(now), dict(now), list[str]()
    for kind in (*FOUND, "cycle"):
        key = _key(kind)
        was, mine, theirs = ({row[key]: row for row in one[kind]} for one in (before, after, now))
        rows, twice = list[dict[str, Any]](), set[str]()
        for name in dict.fromkeys((*theirs, *mine)):
            old, new, there = was.get(name), mine.get(name), theirs.get(name)
            row, clash = there, None
            if new in (old, there):
                pass
            elif there == old:
                row = new
            elif old is None:
                row, clash = new, "the engineer added one with this name too. Remove yours, and"
                clash += " add it again with another name"
                twice.add(name)
            elif there is None:
                clash = "you changed it, and the engineer removed it. It is gone here too"
            elif new is None:
                clash = "you removed it, and the engineer changed it. It is back, as they have it"
            elif len({_what_it_is(kind, one) for one in (old, new, there)}) > 1:
                clash = "you both changed it, and it is about something else now. It is as the"
                clash += " engineer has it"
            else:
                row, both = _merged_fields(old, new, there)
                if both:
                    has = {field: there.get(field) for field in both}
                    clash = f"you both changed {_and(both)}. It has the engineer's: "
                    clash += json.dumps(has, ensure_ascii=False)
            if row is not None:
                rows.append(row)
            if clash is not None:
                clashes.append(f'{LABEL[kind]} "{name}": {clash}.')
        draft[kind] = rows
        basis[kind] = [row for row in now[kind] if row[key] not in twice]
    return Merged(draft, basis, clashes)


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
            f"{_words(fields)}, or use the `groups` or `belts` of change_steps."
        )
    changed = {key: value for key, value in found.items() if key not in change}
    changed |= {key: value for key, value in change.items() if value is not None}
    return draft | {kind: [changed if other is found else other for other in draft[kind]]}


def only_holds(before: dict[str, Any], after: dict[str, Any]) -> bool:
    """Whether `after` finds the same as `before` but for the fields change_group may set. Only
    then can a change of the saved motion hold it: a new group or a longer travel can't."""

    def rest(draft: dict[str, Any]) -> list[Any]:
        things = [*draft["groups"], *draft["belts"]]
        bare = [{key: one[key] for key in one if key not in HOLDS[_kind(one)]} for one in things]
        return [bare, draft["stations"]]

    return rest(before) == rest(after)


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


def approved_ask(
    step: dict[str, Any], change: dict[str, Any], motion: dict[str, Any], why: str
) -> dict[str, Any]:
    """What a question to change an approved step asks, as the ApprovedAsk shape: the step by the
    names on the timeline, each thing that would change, from what to what, and why. No changes
    mean the step would go. The helper says it in the engineer's language."""
    things = things_in(motion)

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
