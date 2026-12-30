"""Rounds of a big cycle: the same steps again, for another printer, nest or pallet.

Kinora writes one round out and says what is different in each of the others. The tool box writes
their steps out in full, so a proposal and motion.json only ever hold plain steps. See
docs/ai-runs.md, "A round again".
"""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping
from typing import Any

from .cycle import ENGINEER_WHY, CycleError, MissingError, names_of, with_fields
from .proposal import number, timing, waits_for

NAMED = ("group", "belt", "thing", "to", "at")
"""The fields of a step that name a group, a belt, a carried thing or a station."""


def _words(swap: dict[str, str]) -> re.Pattern[str] | None:
    """Finds each word of `swap` in a reason, the longest first, and never inside another word or
    number: "Printer 1" is not in "Printer 12". Letters of other languages may stand beside one."""
    if not swap:
        return None
    longest = sorted(swap, key=len, reverse=True)
    return re.compile(rf"(?<![0-9A-Za-z])(?:{'|'.join(map(re.escape, longest))})(?![0-9A-Za-z])")


def _twice(names: Collection[Any]) -> Any | None:
    """The first of `names` that is there twice, if any."""
    seen = set[Any]()
    return next((name for name in names if name in seen or seen.add(name)), None)


def _plain(name: str) -> str:
    """`name` without its case, spaces and dashes: "Door 1" and "door-1" are one name."""
    return "".join(filter(str.isalnum, name.casefold()))


def _only_in_words(
    steps: list[dict[str, Any]], words: Mapping[str, str], left: list[str], names: Mapping[str, str]
) -> None:
    """Refuses a swap that only finds a reason (`left`) but names what the steps move: the round
    would say "Door 2" and still move door 1."""
    for word in left:
        for step in steps:
            for key in NAMED:
                id = step.get(key)
                if not isinstance(id, str) or id in words:
                    continue
                if _plain(word) in (_plain(id), _plain(names.get(id, ""))):
                    raise CycleError(
                        f'"{word}" is only in the reasons. The steps still name "{id}": swap that '
                        "too."
                    )


def _swapped(
    steps: list[dict[str, Any]],
    swaps: list[dict[str, Any]],
    names: Mapping[str, str],
    moves_on: bool,
) -> list[dict[str, Any]]:
    """Copies of `steps` with each swap made, all at the same time, so two things can trade places.
    One that finds nothing is a mistake, as the round would quietly stay as it was, and so are
    swaps that only find reasons, unless the round goes to another place some other way
    (`moves_on`). `names` are the names of the things in the motion, by id."""
    again = _twice([(one.get("group"), one["from"]) for one in swaps])
    if again is not None:
        raise CycleError(f'It swaps "{again[1]}" twice. Give each swap once.')
    words = {one["from"]: str(one["to"]) for one in swaps if isinstance(one["from"], str)}
    places = {
        (one.get("group"), float(one["from"])): one["to"]
        for one in swaps
        if not isinstance(one["from"], str)
    }
    if any(group is None for group, _ in places):
        raise CycleError('A swap of a place names its group: {"group", "from", "to"}.')
    pattern, used, told = _words(words), set[Any](), set[str]()

    def in_words(found: re.Match[str]) -> str:
        told.add(found[0])
        return words[found[0]]

    copies = []
    for step in steps:
        copy = dict(step)
        for key in NAMED:
            if isinstance(step.get(key), str) and step[key] in words:
                used.add(step[key])
                copy[key] = words[step[key]]
        if step["do"] == "move" and (place := (step["group"], float(step["to"]))) in places:
            used.add(place)
            copy["to"] = places[place]
        if pattern is not None:
            copy["why"] = pattern.sub(in_words, step["why"])
        copies.append(copy)
    unused = [f'"{word}"' for word in words if word not in used | told]
    unused += [f'"{group}" to {number(at)}' for group, at in places if (group, at) not in used]
    if unused:
        raise CycleError(
            f"No step it repeats has {', '.join(unused)}, so there is nothing to swap."
        )
    _only_in_words(steps, words, [word for word in words if word not in used], names)
    if told and not used and not moves_on:
        raise CycleError(
            "Its swaps only change words in the reasons, so it would do the same as the round it "
            "repeats. Swap the group, belt, carried thing, station or place too. To do the same "
            "again, leave the swaps out and give the steps a reason that fits every round."
        )
    return copies


def _round(
    source: list[dict[str, Any]],
    asked: dict[str, Any],
    times: dict[str, Any],
    last: str,
    names: Mapping[str, str],
    why: str,
) -> list[dict[str, Any]]:
    """The steps of one round. `times` are when the steps it repeats start and end, and `last` is
    the step of the round before that ends last. `why` is the reason of a copy of a step the
    engineer set by hand, which has none of its own."""
    called = {step["id"]: f"{step['id']}-{asked['name']}" for step in source}
    again = _twice([change["step"] for change in asked.get("changes", [])])
    if again is not None:
        raise CycleError(f'Its changes name "{again}" twice. Give all of them in one.')
    changes = {change["step"]: change for change in asked.get("changes", [])}
    without = set(asked.get("without", []))
    if lost := [id for id in changes if id in without]:
        raise CycleError(f'It changes "{lost[0]}" and leaves it out. Do one of the two.')
    if unknown := [id for id in (*changes, *without) if id not in called]:
        raise CycleError(
            f'"{unknown[0]}" is not one of the steps it repeats. They are: {names_of(called)}.'
        )
    kept = [step for step in source if step["id"] not in without]
    if not kept:
        raise CycleError("It leaves every step out.")
    moves_on = any(key in change for change in changes.values() for key in ("to", "at"))
    copies = _swapped(kept, asked.get("swap", []), names, moves_on)
    # The steps that wait for nothing in the round. The first of them starts the round, and the
    # others keep their distance in time from it.
    opens = [
        step["id"]
        for step in kept
        if waits_for(step["start"]) not in called and "start" not in changes.get(step["id"], {})
    ]
    lead = min(opens, key=lambda id: times[id][0], default=None)
    if lead is None and "start" in asked:
        raise CycleError(
            "Its `start` counts for nothing, as its changes give every step that opens it a start "
            "of its own. Leave one of them out."
        )
    for copy in copies:
        id, start = copy["id"], copy["start"]
        copy["id"] = called[id]
        change = {key: value for key, value in changes.get(id, {}).items() if key != "step"}
        if copy["why"] == ENGINEER_WHY and "why" not in change:
            if not why.strip():
                raise CycleError(
                    f'The engineer set "{id}" by hand, so its copy has no reason. Say `why` you '
                    "repeat it."
                )
            copy["why"] = why.strip()
        if id == lead:
            copy["start"] = asked.get("start", {"after": last})
        elif id in opens:
            wait = round(times[id][0] - times[lead][0], 6)
            copy["start"] = {"with": called[lead]} | ({"wait": wait} if wait else {})
        elif "start" not in change:
            rule = "after" if "after" in start else "with"
            before = start[rule]
            if before in without:
                raise CycleError(
                    f'It leaves out "{before}", but "{id}" waits for it. Give "{id}" a `start` in '
                    "the round's `changes`."
                )
            copy["start"] = start | {rule: called[before]}
        else:
            # A start of its own names steps as the round it repeats does.
            rule = next((rule for rule in ("after", "with") if rule in change["start"]), None)
            if rule is not None:
                before = change["start"][rule]
                change["start"] = change["start"] | {rule: called.get(before, before)}
        if change:
            copy.update(with_fields(copy, change))
    return copies


def repeat(
    cycle: list[dict[str, Any]],
    asked: dict[str, Any],
    names: Mapping[str, str] | None = None,
    why: str = "",
) -> list[dict[str, Any]]:
    """The steps of `cycle` from `first` to `last`, in its order, written out again for each of
    the rounds `asked` for. A round starts as it says, or once the round before it is over. `names`
    are the names of the things in the motion, by id, and `why` is the reason for the repeat."""
    order = [step["id"] for step in cycle]
    for end in ("first", "last"):
        if asked[end] not in order:
            raise MissingError(f'There is no step "{asked[end]}" to repeat. {names_of(order)}.')
    at, until = order.index(asked["first"]), order.index(asked["last"])
    if until < at:
        raise CycleError(f'"{asked["last"]}" stands before "{asked["first"]}" in the cycle.')
    source = cycle[at : until + 1]
    times = timing(cycle)
    before, new, known = source, list[dict[str, Any]](), set(order)
    for one in asked["rounds"]:
        ends = timing([*cycle, *new])
        last = max((step["id"] for step in before), key=lambda id: ends[id][1])
        try:
            before = _round(source, one, times, last, names or {}, why)
            known.update(step["id"] for step in before)
            # A step of a round after it has no time yet, so the next round couldn't tell when this
            # one is over.
            for step in before:
                if (wanted := waits_for(step["start"])) is not None and wanted not in known:
                    raise CycleError(
                        f'"{step["id"]}" waits for "{wanted}". A step of a round can only wait for '
                        "one of the cycle, of its own round or of a round before it."
                    )
        except CycleError as problem:
            raise CycleError(f'Round "{one["name"]}": {problem}') from None
        new += before
    return new
