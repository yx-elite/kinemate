"""Kinemate's tool box: an MCP server that lets Claude look at one machine module, ask the engineer,
hand in a proposal of what moves, change single steps of the cycle or how one group carries or is
mounted, show steps on the timeline, name the parts that hide a step's move, suggest views and a
showcase tour, and change single shots of the tour.

Claude Code starts it for one run as `python -m kinemate_toolbox <run folder>`. The run folder holds
request.json (the ToolboxRequest shape in packages/schema). See docs/ai-runs.md.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable
from functools import cache
from pathlib import Path
from typing import Annotated, Any
from uuid import uuid4

from kinemate_worker.messages import write_json
from kinemate_worker.shapes import SCHEMAS, shape_problem
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import WithJsonSchema

from . import cycle as cycles
from . import proposal as proposals
from .machine import Machine
from .proposal import TOO_LONG, ZERO, number, too_long
from .run_folder import (
    ALLOW,
    CHANGE_ACCEPTED,
    CHANGE_REJECTED,
    ask,
    ask_for,
    ask_set,
    hand_change,
    hand_reply,
    marks_of,
    watch_heartbeat,
)
from .tour import cycle_from, guide, needs_cycle, shot_problems

LOOK = ToolAnnotations(readOnlyHint=True, idempotentHint=True, openWorldHint=False)
SPEAK = ToolAnnotations(readOnlyHint=False, destructiveHint=False, openWorldHint=False)


def _plain_lists(shape: Any) -> Any:
    """`shape` with each fixed-length list of one kind, such as a point [x, y, z], written as a
    plain list of that kind with its length. Some programs, such as Gemini's, refuse a list whose
    items are only given one by one (`prefixItems` with `items: false`)."""
    if isinstance(shape, list):
        return [_plain_lists(item) for item in shape]
    if not isinstance(shape, dict):
        return shape
    plain = {key: _plain_lists(value) for key, value in shape.items()}
    items = plain.get("prefixItems")
    if isinstance(items, list) and items and all(item == items[0] for item in items):
        plain.pop("prefixItems")
        plain["items"] = items[0]
        plain.setdefault("minItems", len(items))
        plain.setdefault("maxItems", len(items))
    return plain


@cache
def _shared_shape(name: str) -> dict[str, Any]:
    """A shape from packages/schema, as Claude sees it."""
    shape = json.loads((SCHEMAS / f"{name}.schema.json").read_text(encoding="utf-8"))
    return _plain_lists(
        {key: value for key, value in shape.items() if key not in ("$schema", "title")}
    )


def _proposal_shape() -> dict[str, Any]:
    """The Proposal shape, so Claude sees every field it must fill in. Without `allowed`, which only
    the tool box writes."""
    shape = _shared_shape("Proposal")
    shape["properties"].pop("allowed", None)
    return shape


def _step_shape() -> dict[str, Any]:
    """One step of the cycle, as a proposal has it."""
    return _proposal_shape()["properties"]["cycle"]["items"]


def _step_fields() -> dict[str, Any]:
    """The fields of a step that can change, as a move, a run or a pass has them: `to` is a place
    in mm or degrees for a move, a station for a run, and the new holder for a pass."""
    move, run, passes = (found["properties"] for found in _step_shape()["oneOf"])
    return move | {"to": {"anyOf": [move["to"], run["to"], passes["to"]]}, "at": passes["at"]}


def _change_shape() -> dict[str, Any]:
    """A change to one step: its name, why, and the fields to change."""
    fields = _step_fields()
    return {
        "type": "object",
        "properties": {
            "step": {"type": "string"},
            "why": {"type": "string", "minLength": 1},
            **{key: fields[key] for key in cycles.EDITABLE},
        },
        "required": ["step", "why"],
        "additionalProperties": False,
    }


def _group_shape_fields() -> dict[str, Any]:
    """Every field a slide or turn group has, as a proposal has it."""
    return {
        key: value
        for kind in _proposal_shape()["properties"]["groups"]["items"]["oneOf"]
        for key, value in kind["properties"].items()
    }


def _approved_change_shape() -> dict[str, Any]:
    """A change to an approved step the engineer must allow first, or to what the group it moves
    does, or its removal."""
    fields = _step_fields()
    group = _group_shape_fields()
    return {
        "type": "object",
        "properties": {
            **{key: fields[key] for key in cycles.EDITABLE[1:]},
            **{key: group[key] for key in cycles.SHAPE},
            "remove": {"type": "boolean"},
        },
        "additionalProperties": False,
    }


def _group_change_shape() -> dict[str, Any]:
    """A change to one group or belt: each field change_group may set, each null to clear."""
    shape = _proposal_shape()["properties"]
    fields = shape["belts"]["items"]["properties"] | _group_shape_fields()
    return {
        "type": "object",
        "properties": {key: {"anyOf": [fields[key], {"type": "null"}]} for key in cycles.ALL_HOLDS},
        "minProperties": 1,
        "additionalProperties": False,
    }


def _shot_fields() -> dict[str, Any]:
    """The fields of a shot of the tour that can change, null to clear the ones that may go."""
    changed = _shared_shape("ToolboxChange")["properties"]["shots"]["items"]["properties"]["shot"]
    return next(found for found in changed["anyOf"] if found["type"] == "object")["properties"]


def _shot_change_shape() -> dict[str, Any]:
    """A change to one shot: its id, why, and the fields to change."""
    return {
        "type": "object",
        "properties": {
            "shot": {"type": "string"},
            "why": {"type": "string", "minLength": 1},
            **_shot_fields(),
        },
        "required": ["shot", "why"],
        "additionalProperties": False,
    }


def _new_shot_shape() -> dict[str, Any]:
    """A shot to add to the tour: any of its fields, with what each one has."""
    return {
        "type": "object",
        "properties": _shot_fields(),
        "required": ["title", "seconds"],
        "additionalProperties": False,
    }


Proposal = Annotated[dict[str, Any], WithJsonSchema(_proposal_shape())]
Views = Annotated[list[dict[str, Any]], WithJsonSchema(_shared_shape("SuggestedViews"))]
# The longest name a view may have, as the shared shape says.
VIEW_NAME_MAX: int = _shared_shape("SuggestedViews")["items"]["properties"]["name"]["maxLength"]
Shots = Annotated[list[dict[str, Any]], WithJsonSchema(_shared_shape("SuggestedTour"))]
# The longest title a shot of the tour may have, as the shared shape says.
SHOT_TITLE_MAX: int = _shared_shape("SuggestedTour")["items"]["properties"]["title"]["maxLength"]
ShotChanges = Annotated[
    list[dict[str, Any]],
    WithJsonSchema({"type": "array", "items": _shot_change_shape(), "minItems": 1}),
]
NewShot = Annotated[dict[str, Any], WithJsonSchema(_new_shot_shape())]
Step = Annotated[dict[str, Any], WithJsonSchema(_step_shape())]
StepChanges = Annotated[
    list[dict[str, Any]], WithJsonSchema({"type": "array", "items": _change_shape(), "minItems": 1})
]
ApprovedChange = Annotated[dict[str, Any], WithJsonSchema(_approved_change_shape())]
GroupChange = Annotated[dict[str, Any], WithJsonSchema(_group_change_shape())]


MOST_QUESTIONS = 4
"""How many questions one ask_engineer call may hold."""

MOST_WHY = 180
"""The longest reason an answer to the compare page's question may have, as the schema says."""

FEW_PARTS = 3
"""How many parts of a long list an answer about every shot names."""

MoreQuestions = Annotated[
    list[dict[str, Any]],
    WithJsonSchema(
        {
            "type": "array",
            "maxItems": MOST_QUESTIONS - 1,
            "items": {
                "type": "object",
                "properties": {
                    "question": {"type": "string", "minLength": 1},
                    "options": {"type": "array", "items": {"type": "string"}},
                    "several": {"type": "boolean"},
                    "recommended": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["question"],
                "additionalProperties": False,
            },
        }
    ),
]


def checked_question(asked: dict[str, Any]) -> dict[str, Any]:
    """One question as its file holds it, or a ToolError that says what is wrong with it."""
    question = asked.get("question")
    if not isinstance(question, str) or not question.strip():
        raise ToolError('Every question needs its "question" in words.')
    options = asked.get("options") or []
    if not isinstance(options, list) or not all(isinstance(option, str) for option in options):
        raise ToolError('Give the options in words, such as ["200 mm/s", "100 mm/s"].')
    several, recommended = bool(asked.get("several")), asked.get("recommended") or []
    if not isinstance(recommended, list):
        raise ToolError('Give "recommended" as a list, such as ["200 mm/s"].')
    if several and len(options) < 2:
        raise ToolError('"several" needs at least two options to tick.')
    unknown = [pick for pick in recommended if pick not in options]
    if unknown:
        raise ToolError(f'"recommended" must name options word for word. Not one: {unknown}')
    if not several and len(recommended) > 1:
        raise ToolError('Recommend one option, or set "several" to let them tick more.')
    return {"question": question, "options": options, **marks_of(several, recommended)}


def short(value: Any) -> Any:
    """`value` with every number to two decimals, so an answer isn't long for nothing."""
    if isinstance(value, dict):
        return {key: short(item) for key, item in value.items()}
    if isinstance(value, list):
        return [short(item) for item in value]
    return round(value, 2) if isinstance(value, float) else value


PART_LISTS = ("parts", "seeThrough", "hides", "shows")
"""The fields of a shot that may list many parts."""


def few_parts(shot: dict[str, Any]) -> dict[str, Any]:
    """`shot` with only the first parts of each long list, and how many more there are: on a big
    machine the lists are nearly all of the camera line."""
    lists = {key: shot[key] for key in PART_LISTS if isinstance(shot.get(key), list)}
    cut = {
        key: [*parts[:FEW_PARTS], f"and {len(parts) - FEW_PARTS} more"]
        for key, parts in lists.items()
        if len(parts) > FEW_PARTS + 1
    }
    return shot | cut


def set_on(shot: dict[str, Any], fields: dict[str, Any]) -> dict[str, Any]:
    """The `fields` a change sets on `shot`, to check. A walk may go through things the shot looks
    through, so a change to one of the two is checked with the other."""
    pair = ("camera", "seeThrough")
    keeps = {key: shot[key] for key in pair if key in shot and any(one in fields for one in pair)}
    return {key: value for key, value in (keeps | fields).items() if value is not None}


def unfit_fields(fields: dict[str, Any]) -> list[str]:
    """What is wrong with the `fields` a change sets on a shot where the shape would only say that
    nothing fits: a null on a field every shot has, and a camera with a piece missing."""
    may_go = {
        key for key, shape in _shot_fields().items() if {"type": "null"} in shape.get("anyOf", [])
    }
    problems = [
        f'- "{key}" can\'t be cleared: leave it out to keep it as it is.'
        for key, value in fields.items()
        if value is None and key not in may_go
    ]
    camera = fields.get("camera")
    if isinstance(camera, dict):
        needs = ("points", "eye") if "points" in camera or "eye" in camera else ("start", "end")
        problems += [
            f'- The camera has no "{key}": it goes from its "start" to its "end", or walks '
            'through its "points" with its "eye" that high above the floor.'
            for key in needs
            if key not in camera
        ]
    return problems


def read_request(folder: Path) -> dict[str, Any]:
    request = json.loads((folder / "request.json").read_text(encoding="utf-8"))
    problem = shape_problem("ToolboxRequest", request)
    if problem is not None:
        raise ValueError(f"request.json doesn't fit its shape: {problem}")
    return request


def make_server(request: dict[str, Any]) -> MCPServer:
    up = request["up"].upper()

    @cache
    def machine() -> Machine:
        # On the first call, not at the start, so Claude Code connects fast even for a big file.
        return Machine.read(Path(request["tree"]), Path(request["parts"]), request["up"])

    server = MCPServer(
        "kinemate",
        instructions=(
            "Looks at one machine module through its parts tree and part list, read from its STEP "
            f"file. Lengths are mm in the drawing's own axes, and +{up} is up. A path names a part "
            "from the top assembly down, such as 'Line/Conveyor:1/Leg 870:3'. Copies of one part "
            "share one row. A long answer stops early and says how many more rows there are."
        ),
    )

    @server.tool(annotations=LOOK)
    def overview() -> dict[str, Any]:
        """The machine at a glance: its size and box, its top assemblies, and its parts with the
        most copies. Start here."""
        return machine().overview()

    @server.tool(annotations=LOOK)
    def list_children(path: str) -> dict[str, Any]:
        """What is inside one assembly, one row per different part or sub-assembly, with its copies,
        size and centre."""
        return machine().children(path)

    @server.tool(annotations=LOOK)
    def search_parts(text: str) -> dict[str, Any]:
        """Parts and assemblies whose name holds `text`, any case, such as 'cylinder', 'stopper'
        or 'valve'. One row per different part, with every copy's path."""
        return machine().search(text)

    @server.tool(annotations=LOOK)
    def parts_in_region(low: list[float], high: list[float]) -> dict[str, Any]:
        """Parts whose centre lies in a box in space: `low` and `high` are its corners, as X, Y and
        Z in mm."""
        return machine().region(low, high)

    @server.tool(annotations=LOOK)
    def part_info(path: str) -> dict[str, Any]:
        """Everything known about one part or assembly: where it sits in the tree, its copies, size
        and centre. For a part also its volume, whether it is long and round, its main centre line,
        and the other parts whose centre sits on that line, such as a rod in its barrel."""
        return machine().info(path)

    if request.get("asks") == "question":
        # A run that answers one question of the compare page only looks, and hands in its answer.
        @server.tool(annotations=SPEAK)
        async def answer_question(why: str, answer: str = "", cannot_tell: bool = False) -> str:
            """Hands in your answer to the engineer's question, once. `answer` is written exactly as
            the question says, such as "100" or "same". `why` is the reason, for the engineer: one
            or two short sentences, about 20 words. When nothing you find settles it, leave
            `answer` out, set `cannot_tell`, and say in `why` what is missing and what to check."""
            if not cannot_tell and not answer.strip():
                raise ToolError("Give an answer, or set cannot_tell.")
            if not why.strip() or len(why.strip()) > MOST_WHY:
                raise ToolError(f"Give why, in {MOST_WHY} characters at most.")
            reply = {"why": why.strip()}
            if not cannot_tell:
                reply["answer"] = answer.strip()
            said = await hand_reply(Path(request["questions"]), reply, request["answerWithin"])
            if said is None:
                raise ToolError("Kinemate didn't take the answer in time. Hand it in again.")
            return said

        return server

    @server.tool(annotations=SPEAK)
    async def ask_engineer(
        question: str,
        options: list[str] | None = None,
        several: bool = False,
        recommended: list[str] | None = None,
        more: MoreQuestions | None = None,
    ) -> str:
        """Asks the engineer one short question that the part list can't settle, such as how far a
        cylinder travels or how fast a belt runs. Give the likely answers in `options`, your best
        guess first. Set `several` when more than one option can be true at once, such as which
        stations stop a pallet: the engineer then ticks all that apply. Name in `recommended` the
        options you would pick yourself, word for word, when you have a real reason to prefer
        them. When you have more than one question, give the others in `more`, each with the
        same fields, four questions at most in all: the engineer answers them one after the
        other, may go back, and sends all answers together. Waits for the answer, up to 30
        minutes."""
        first = {"question": question, "options": options, "several": several}
        asked = [
            checked_question({**first, "recommended": recommended}),
            *map(checked_question, more or []),
        ]
        if len(asked) > MOST_QUESTIONS:
            raise ToolError(f"Ask {MOST_QUESTIONS} questions at most in one go.")
        folder, within = Path(request["questions"]), request["answerWithin"]
        if len(asked) > 1:
            return await ask_set(folder, asked, within)
        return await ask(folder, asked[0], within)

    # The changes to approved steps the engineer allowed in this run, by step name, each with the
    # time of the approval they saw.
    allowances: dict[str, dict[str, Any]] = {}

    def read_cycle() -> cycles.Cycle:
        try:
            return cycles.read_cycle(request, allowances)
        except cycles.CycleError as problem:
            raise ToolError(str(problem)) from None

    def checked(
        proposal: dict[str, Any], cycle: cycles.Cycle | None, refused: str
    ) -> dict[str, Any]:
        """A whole draft, checked against the part list and the engineer's approvals, with the
        approved steps the engineer let it change in `allowed`."""
        proposal = {key: value for key, value in proposal.items() if key != "allowed"}
        problems = proposals.check(proposal, machine().nodes)
        allowed: list[dict[str, str]] = []
        if cycle is not None and cycle.saved is not None and not problems:
            allowed = cycle.allowed(proposal)
            problems = cycles.approval_problems(
                cycle.saved["steps"],
                proposal["cycle"],
                allowed,
                cycle.saved["groups"],
                proposal["groups"],
            )
        if problems:
            listed = "\n".join(f"- {problem}" for problem in problems[: proposals.MOST])
            raise ToolError(f"{refused}\n{listed}")
        if allowed:
            proposal["allowed"] = sorted(allowed, key=lambda one: one["id"])
        return proposal

    def hand_in(proposal: dict[str, Any], cycle: cycles.Cycle | None, refused: str) -> None:
        """Checks a whole draft and writes it for the helper, which saves it as a proposal."""
        write_json(Path(request["proposal"]), checked(proposal, cycle, refused))

    async def change(
        content: dict[str, Any], done: str, after: Callable[[], str] | None = None
    ) -> str:
        """Hands a change to the saved motion or the tour to the helper and waits until the
        engineer accepted or rejected it, or until it is in, when they don't ask first. Then it
        says `done`, and the facts after it: the helper's check, or what `after` finds in the run
        folder, which the helper wrote again."""
        answer, check = await hand_change(
            Path(request["questions"]), content, request["answerWithin"]
        )
        if answer == CHANGE_ACCEPTED:
            facts = after() if after else cycles.said_check(check) if check else None
            return done if facts is None else f"{done}\n\n{facts}"
        if answer == CHANGE_REJECTED:
            return "The engineer rejected this change."
        if answer is None:
            return "No answer came in time, so nothing changed."
        return f"Nothing changed: {answer}"

    @server.tool(annotations=SPEAK)
    def submit_proposal(proposal: Proposal) -> str:
        """Hands in what moves and a first draft of the cycle, in the drawing's own axes, in mm.

        belts: each belt, its parts, `direction` (the way it carries things) and `surface` (the
        height of its top along the up axis). A machine without a belt hands in `belts: []`.
        groups: parts that move together. A "slide" moves
        along `axis` by up to `travel` mm; a "turn" turns about `axis` through `origin` by up to
        `travel` degrees; `modelledAt` is where the drawing shows it, from 0 to `travel`: for a
        cylinder, how far its rod is out of its body, not how high what it lifts stands. A slide
        or turn mounted on another one names it in `on` and moves with it, such as a gripper on
        its lift on its carriage. A belt on something that moves, such as a conveyor section on a
        lift, names that slide or turn in `on` too: it moves with it, and so does what rides on it.
        Its stations, and a pass `at` them, are where the drawing shows them on that belt.

        A "carried" group is ONE thing the machine carries, such as one pallet or one workpiece:
        make one group for each, never one group for all pallets, because each is at its own
        place. Its `on` is what it rests on in the drawing: the belt it rides, also when the
        drawing shows a lifter holding it up; the slide or turn whose fixture it sits in, such as
        an index table, or that grips it; or left out when it rests on something that never
        moves. A workpiece on its pallet, or a cap pressed onto a housing, is held by that
        carried thing: its `on` (or a pass `to`) names it, and it goes wherever that goes.
        Something always holds it, and that changes as the cycle plays; it keeps its place as it
        changes hands:
        - A belt's run carries what is on it to the next station ahead, or to the station `to`.
        - A slide that lifts or pushes what stands on it says `carries: {from, way}`: how far
          along its travel it meets the thing. A lifter, or anything a part rests on, lifts (the
          default): a pop-up that travels 10 mm before it touches the pallet has
          `carries: {from: 10}`: it lifts the pallet from there, and on its way down leaves it on
          the belt at 10 mm and goes on alone. A pusher or an ejector has `way: "pushes"`: it
          takes the thing along from `from` and leaves it where it pushed it the moment it starts
          back. Either way, the belt can then carry it on. A thing pushed onto something else,
          such as from a table onto a belt, also needs a pass `to` that at the end of the push.
        - Anything else is a step {do: "pass", thing, to}: a gripper or a clamp takes it (`to`
          its group), puts it on a belt (`to` the belt) or sets it down (`to: "ground"`). The
          thing changes hands as the step starts.
        - A thing that leaves the machine passes `to: "away"` and fades out. It comes back with
          a pass to a belt or group, `at` a station, and fades in: this is how a pallet goes
          from the end of one belt to the start of another.

        A belt may say its `speed` in mm/s: each thing it carries then rides at that speed and
        waits at its station once it gets there. A turn with no end stop, such as an index table,
        `spins`: its moves may go on past its travel (to 90, 180, 270, 360). A pulley that turns
        with its belt says `drivenBy: {belt, diameter}` and needs no steps.
        A slide or turn whose point is joined to another one by a pin, such as a cylinder's rod
        end on its lever, says `pinnedTo: {group, at}`, with `at` the pin's middle as drawn. The
        pin closes a loop of three slides and turns that move in one plane: only one of them has
        steps or a `startsAt`, and Kinemate moves the other two so the point stays joined the
        whole way.
        A carried thing may have `copies`, more of the same thing the drawing doesn't show, such
        as more pallets: [{id, name, at, on}], each starting at the station `at`.

        stations: where the machine works on what it carries: the middle of the stopped thing.
        cycle: the steps in order. A step moves a group `to` a place, runs a belt or passes a
        thing, and starts first, `after` another step ends or `with` it, then `wait` seconds.
        Each group starts the cycle where the drawing shows it (`modelledAt`), or at `startsAt`.
        A cycle repeats, so each slide and turn ends it where it started it.
        Every finding says why (`evidence`) and how `sure` you are. Steps the engineer approved
        must stay as they are but for their start. A wrong proposal comes back with what to fix;
        hand it in again. To change a few steps, use change_steps, add_step or remove_step; to
        change how one group carries or what a group or belt is mounted on, change_group."""
        cycle = read_cycle() if "motion" in request else None
        hand_in(proposal, cycle, "Not handed in. Fix these, then hand it in again:")
        return "Handed in. Kinemate shows it to the engineer now."

    @server.tool(annotations=LOOK)
    def cycle(after: str = "") -> dict[str, Any]:
        """The machine's cycle as the engineer sees it now. First `check`: what holds what as the 3D
        view plays it, with a line that starts with "Wrong" for each thing to fix. Then what moves
        (`groups`: what each is mounted on, what it carries from where, where it starts, and what
        holds each carried thing at the start), and each step: when it starts and ends, and whether
        the engineer approved it. Read it before you change steps: the engineer may have approved
        or changed some since. A long cycle takes more than one answer: `goesOn` says so, and
        `after`, the id of the last step you got, gives the steps that follow it."""
        kept = Path(request["check"]) if "check" in request else None
        check = kept.read_text(encoding="utf-8") if kept is not None and kept.exists() else None
        try:
            return cycles.said_cycle(read_cycle().summary(), check, after)
        except cycles.CycleError as problem:
            raise ToolError(str(problem)) from None

    async def edit(make: Any, why: str) -> str:
        """Makes a change to the cycle as the engineer sees it. While Kinora's whole draft waits
        for the engineer, it goes into that draft, as a new proposal. Once the cycle is the
        engineer's own, it goes to them as a change they see, and accept or reject when they ask
        first: never a whole new proposal over their motion."""
        cycle = read_cycle()
        if cycle.draft is None:
            raise ToolError("There is no cycle yet. Find what moves and hand in a proposal first.")
        try:
            draft = make(cycle)
        except cycles.CycleError as problem:
            raise ToolError(str(problem)) from None
        refused = "Nothing changed. Fix these, then try again:"
        if cycle.waiting:
            hand_in(draft, cycle, refused)
            return "Done. The engineer sees it on the timeline as your draft."
        draft = checked(draft, cycle, refused)
        steps = cycles.changed_steps(cycle.draft, draft)
        groups = cycles.changed_groups(cycle.draft, draft)
        if not steps and not groups:
            return "Nothing changed: the steps are like that already."
        content: dict[str, Any] = {"why": why.strip() or "No reason given."}
        if steps:
            content["steps"] = steps
        if groups:
            content["groups"] = groups
        if "allowed" in draft:
            content["allowed"] = draft["allowed"]
        return await change(content, "Done. It is on the engineer's timeline now.")

    @server.tool(annotations=SPEAK)
    async def change_steps(changes: StepChanges) -> str:
        """Changes fields of the steps you name and leaves every other step as it is: `start`,
        `time` (seconds), `to` (mm or degrees for a move, the station for a run, the new holder
        for a pass), `profile` (how a move speeds up and slows down) or `at` (the station a
        passed thing shows up at).
        Each change names its `step` and says `why`. Use this to fix single steps, never a whole
        new proposal. A step the engineer approved may only get a new start. Once the cycle is
        the engineer's, they may be asked to accept each change first: this waits for that."""
        whys = dict.fromkeys(str(found.get("why", "")).strip() for found in changes)
        return await edit(
            lambda cycle: cycles.change_steps(cycle.draft, changes, cycle),
            " ".join(why for why in whys if why),
        )

    @server.tool(annotations=SPEAK)
    async def add_step(step: Step) -> str:
        """Adds one step to the cycle, with its own new name: a move, a belt's run, or a pass of
        a carried thing to a new holder (see submit_proposal). A workpiece set on its pallet, or
        a cap pressed onto a housing, passes `to` that carried thing and then moves with it."""
        return await edit(
            lambda cycle: cycles.add_step(cycle.draft, step), str(step.get("why", ""))
        )

    @server.tool(annotations=SPEAK)
    async def remove_step(step: str, why: str = "") -> str:
        """Takes one step out of the cycle, and says `why` in one short sentence. Steps that wait
        for it must wait for another first."""
        return await edit(lambda cycle: cycles.remove_step(cycle.draft, step, cycle), why)

    @server.tool(annotations=SPEAK)
    async def change_group(id: str, change: GroupChange, why: str) -> str:
        """Changes fields of one group or belt and leaves everything else as it is. `id` names the
        group or belt. Say `why` in one short sentence. In `change`, each null to clear it:
        - `on`: for a slide, turn or belt, the slide or turn it is mounted on; for a carried
          thing, who holds it as the cycle starts (a belt, a slide or turn, or another carried
          thing).
        - `carries`: {from, way} for a slide or turn (see submit_proposal).
        - `startsAt`: for a slide or turn, where it stands as the cycle starts, in mm or degrees,
          when that isn't where the drawing shows it, such as a stopper drawn down that must be
          up when the cycle starts.
        - `spins`: true for a turn with no end stop, such as an index table or a pulley: its moves
          may go past its travel, round and round (to 90, 180, 270, 360).
        - `drivenBy`: {belt, diameter} for a turn that turns with a belt, such as its drive
          pulley: it turns 360 degrees for each pi times diameter mm the belt runs, and has no
          steps. The belt needs a `speed`.
        - `pinnedTo`: {group, at} for a slide or turn joined to another by a pin at `at`, in
          mm as drawn, such as a rod end on its lever (see submit_proposal). Only one group in
          the loop the pin closes has steps or a `startsAt`; the pin moves the others.
        - `speed`: for a belt, how fast it carries, in mm/s. Each thing then rides at that speed
          and waits at its station once it gets there.
        - `copies`: for a carried thing, the whole list of more of it that the drawing doesn't
          show, such as more pallets: [{id, name, at, on}], each with its own id, the station
          `at` which it starts, and what holds it there (`on`, as the thing it copies when left
          out). Steps then name each copy by its id.
        Use this instead of a whole new proposal. Once the cycle is the engineer's, they may be
        asked to accept the change first: this waits for that."""
        return await edit(lambda cycle: cycles.change_group(cycle.draft, id, change), why)

    @server.tool(annotations=LOOK)
    def play(start: float = 0, end: float | None = None) -> str:
        """Plays part of the cycle on the engineer's timeline and in 3D, from `start` to `end`
        seconds (the end of the cycle when left out), so they see the move you talk about. Changes
        nothing."""
        total = read_cycle().summary().get("cycleTime")
        if total is None:
            raise ToolError("There is no cycle yet. Find what moves and hand in a proposal first.")
        if start < 0 or (end is not None and end <= start):
            raise ToolError("Give a start of 0 or more, and an end after it.")
        if start >= total:
            raise ToolError(f"The cycle takes {total} s: start before that.")
        until = total if end is None else min(end, total)
        return f"Playing {number(start)} to {number(until)} s on the page."

    @server.tool(annotations=LOOK)
    def select_steps(steps: list[str]) -> str:
        """Chooses steps on the engineer's timeline, by their names, and opens the first one's card
        beside the 3D view, so they see which steps you mean. Changes nothing."""
        cycle = read_cycle()
        if not steps:
            raise ToolError("Name at least one step.")
        try:
            for id in steps:
                cycle.step(id)
        except cycles.CycleError as problem:
            raise ToolError(str(problem)) from None
        return "Chosen on the timeline."

    @server.tool(annotations=SPEAK)
    async def propose_see_through(step: str, parts: list[str], why: str) -> str:
        """Names the parts that hide a step's move, such as a guard over a pop-up, so they turn
        see-through while that step plays. Say `why` in one short sentence. The engineer accepts
        or removes them on the step's card. Copy part paths from the tools."""
        cycle = read_cycle()
        if cycle.waiting or cycle.saved is None:
            raise ToolError(
                "The engineer hasn't taken your draft into the motion yet. Propose see-through "
                "parts once they have."
            )
        if not any(found["id"] == step for found in cycle.saved["steps"]):
            names = ", ".join(found["id"] for found in cycle.saved["steps"]) or "none"
            raise ToolError(f'There is no step "{step}". The steps are: {names}.')
        unknown = [path for path in parts if path not in machine().nodes]
        if not parts or unknown:
            raise ToolError(
                f'"{unknown[0]}" is no path in the part list. Copy paths from the tools.'
                if unknown
                else "Name at least one part."
            )
        content = {
            "why": why.strip() or "It hides the move.",
            "seeThrough": {"step": step, "parts": parts},
        }
        return await change(
            content,
            "Proposed. The engineer sees the parts on the step's card and accepts or removes them.",
        )

    @server.tool(annotations=LOOK)
    def suggest_views(views: Views) -> str:
        """Suggests saved views, when the engineer asks for views of the machine: one for each
        place worth a look, such as each station, a lift at its top, or where a gripper picks.
        Each view has a short `name`, such as "Infeed stopper", the `parts` it shows (copy paths
        from the tools; an assembly shows all its parts) and the side it looks `from`, in the
        drawing's own axes: -1, 0 or 1 for each of X, Y and Z, such as [1, -1, 1] from +X, -Y and
        above when Z is up. Look from a side where nothing hides the parts, and from above more
        than from below. When something stands in front of the parts from every side, such as a
        guard round a lift, set `cut` to true: the view cuts the machine through the middle of
        its parts, square to that side, and what stands in front of them is cut away. Kinemate
        frames the parts from that side; the engineer previews each view and adds the ones they
        want, at most nine. Changes nothing until they do."""
        problem = shape_problem("SuggestedViews", views)
        if problem is not None:
            raise ToolError(f"Not suggested: {problem}")
        nodes = machine().nodes
        problems: list[str] = []
        seen: set[str] = set()
        for view in views:
            name = view["name"].strip()
            # The page counts a name's length after trimming, in UTF-16 units, as JavaScript does.
            if not name:
                problems.append("A view has no name: give each a short one.")
                continue
            if len(name.encode("utf-16-le")) // 2 > VIEW_NAME_MAX:
                problems.append(f'"{name}" is too long: keep a name to {VIEW_NAME_MAX} characters.')
            if name.lower() in seen:
                problems.append(f'Two views are called "{name}": give each its own name.')
            seen.add(name.lower())
            if not any(view["from"]):
                problems.append(f'"{name}" looks from no side: give "from" a -1 or 1.')
            unknown = next((path for path in view["parts"] if path not in nodes), None)
            if unknown is not None:
                problems.append(
                    f'"{unknown}" in "{name}" is no path in the part list. '
                    "Copy paths from the tools."
                )
        if problems:
            listed = "\n".join(f"- {problem}" for problem in problems[: proposals.MOST])
            raise ToolError(f"Not suggested. Fix these, then try again:\n{listed}")
        count = "one view" if len(views) == 1 else f"{len(views)} views"
        return (
            f"Suggested {count}. The engineer previews them in the chat and adds the ones "
            "they want."
        )

    @server.tool(annotations=LOOK)
    def tour_guide(skip: int = 0) -> dict[str, Any]:
        """How to film a showcase tour of this machine, as a film crew would: read it before
        suggest_tour. The `playbook` and `recipes` by kind of machine say what to film and how;
        `machine` gives its box, up, front and right; `distances` how far a wide, station and
        close-up camera stands, in mm; `example` a wide shot worked out; and `cycle` what moves,
        with where each product and group stands as each step starts, so each camera is placed
        where the product is at that time. A long cycle takes more than one answer: with `skip`, the
        steps you have already, it gives only `cycle` after them."""
        facts = Path(request["tour"]) if "tour" in request else None
        known = facts.read_text(encoding="utf-8") if facts is not None and facts.exists() else None
        if known is not None and skip > 0:
            return {"cycle": cycle_from(known, skip)}
        return guide(machine(), request.get("front"), known)

    def check_shots(shots: list[tuple[str, dict[str, Any]]], refused: str) -> None:
        """Checks shots of the tour, or the fields a change sets on them, against the part list
        and the cycle, and refuses them with what to fix."""
        # The steps a shot may wait for and the groups a camera may follow: only read when needed.
        steps: set[str] = set()
        groups: list[dict[str, Any]] = []
        if any(needs_cycle(shot) for _, shot in shots):
            cycle = read_cycle()
            steps = {found["id"] for found in (cycle.draft["cycle"] if cycle.draft else [])}
            steps |= {found["id"] for found in (cycle.saved["steps"] if cycle.saved else [])}
            # A group the draft has is the one that plays: its parts stand in for the saved ones.
            drafted = {
                group["id"]: group for group in (cycle.draft["groups"] if cycle.draft else [])
            }
            saved = cycle.saved["groups"] if cycle.saved else []
            groups = [*drafted.values(), *(group for group in saved if group["id"] not in drafted)]
        problems = shot_problems(shots, machine(), steps, groups, SHOT_TITLE_MAX)
        if problems:
            listed = "\n".join(f"- {problem}" for problem in problems[: proposals.MOST])
            raise ToolError(f"{refused} Fix these, then try again:\n{listed}")

    @server.tool(annotations=LOOK)
    def suggest_tour(shots: Shots) -> str:
        """Suggests a whole new showcase tour, when the engineer asks for one: the cycle plays on
        and on while the camera goes from shot to shot, for a demo or a video. Read tour_guide
        first. To change single shots of the tour they have, use change_shots instead.
        Two to twenty shots, in order. Each shot has a short `title`, a line of `words` saying
        what to watch for, the `parts` it frames (copy paths from the tools; leave it out for the
        whole machine, or for the parts of its step), the side it looks `from` as for
        suggest_views, its camera `move` (push, orbit, crane, slide or pull), the `step` it waits
        for (an id from the cycle tool; the camera gets there just before it starts) and how many
        `seconds` it stays, 3 to 30. Give a shot its own `camera` to place it exactly, as
        tour_guide shows: a `start` and an `end`, each a `position` and a `target` in mm, and
        `follow`, what it rides along with (its poses are then as the step starts): the id of a
        carried thing or group, or the path of a part or sub-assembly inside one, such as the
        gripper at the end of a turning arm. Or give it a walk: `points` on the floor, each with
        what it `looks` at, and `eye`. `transition` is how the tour goes into a shot: it
        glides there when left out, or a `cut` or a `fade` through dark. `seeThrough` draws parts
        see-through while the shot shows: `auto` for the parts in the way of what it looks at, or
        a list of paths. `hides` leaves parts out of its picture. The engineer previews the tour
        and may add it to the tours they have. Changes nothing until they do."""
        problem = shape_problem("SuggestedTour", shots)
        if problem is not None:
            raise ToolError(f"Not suggested: {problem}")
        check_shots(
            [(f"shot {at}", shot) for at, shot in enumerate(shots, start=1)], "Not suggested."
        )
        return (
            f"Suggested a tour of {len(shots)} shots. The engineer previews it in the chat and "
            "may add it to the tours they have."
        )

    def read_line() -> dict[str, Any]:
        """The camera line of the tour as it is now, which the helper keeps in the run folder."""
        file = Path(request["camera"]) if "camera" in request else None
        if file is None or not file.exists():
            raise ToolError(
                "There is no camera line yet. It shows on the engineer's Motion page once the "
                "machine has a cycle."
            )
        line = json.loads(file.read_text(encoding="utf-8"))
        problem = shape_problem("CameraLine", line)
        if problem is not None:
            raise ToolError(f"The camera line can't be read: {problem}")
        return line

    def named_shot(line: dict[str, Any], id: Any) -> dict[str, Any]:
        """The shot of the camera line with this id, or a ToolError that lists them."""
        found = next((shot for shot in line["shots"] if shot["id"] == id), None)
        if found is None:
            known = ", ".join(f"{shot['number']} is {shot['id']}" for shot in line["shots"])
            raise ToolError(f'There is no shot "{id}". The ids by number: {known}.')
        return found

    async def film(shots: list[dict[str, Any]], checks: list[Any], why: str) -> str:
        """Hands a change to shots of the tour to the helper, and says how they are after it.
        `checks` are the shots to check first, each with its name in words."""
        content = {"why": why.strip() or "No reason given.", "shots": shots}
        unfit = [problem for one in shots for problem in unfit_fields(one["shot"] or {})]
        if unfit:
            listed = "\n".join(unfit)
            raise ToolError(f"Nothing changed. Fix these, then try again:\n{listed}")
        problem = shape_problem("ToolboxChange", {"format": 1, **content})
        if problem is not None:
            raise ToolError(f"Nothing changed: {problem}")
        check_shots(checks, "Nothing changed.")

        def after() -> str:
            line = read_line()
            named = {shot["id"] for shot in shots}
            now = [few_parts(shot) for shot in line["shots"] if shot["id"] in named]
            return json.dumps(short({"shots": now, "gaps": line["gaps"]}), ensure_ascii=False)

        return await change(content, "Done. It is on the engineer's camera row now.", after)

    @server.tool(annotations=LOOK)
    def camera_line(shot: str = "", hidden: bool = False) -> dict[str, Any]:
        """The showcase tour as the engineer sees it on the camera's row of the timeline. A machine
        can have several: this is the one that was open when they wrote, by its `name`, and the shot
        tools change only that one. Each shot has its `number`, as the engineer counts them, its
        `id` for the shot tools, when it `starts` and `ends`, in seconds of the cycle in loop number
        `cycle`, and its fields as for suggest_tour. `camera` is a camera of its own. For any other
        shot Kinemate places the camera, and `shown` says where it stands as the shot starts and
        ends: place one from there to make a shot closer. `gaps` are the stretches of the cycle no
        shot shows: the film skips them. Over a gap of up to a second the shot before stays on, so
        it `ends` later than its `seconds` say: to end it a little sooner, start the next one sooner
        too. `made` true means the tour is still the automatic one, made from the cycle; your first
        change makes it the engineer's own. To change such a tour and steps too, change its shots
        first: once a step is gone it is made again. `hides` are the parts the film leaves out in
        every shot. Read it before you change shots. Long lists of parts end with "and 9 more": give
        the id of one `shot` to read that shot with all its parts, before you change its `parts`,
        `seeThrough`, `hides` or `shows`. With `hidden` true you read all of the tour's `hides`."""
        line = read_line()
        if hidden:
            return {"hides": line.get("hides", [])}
        if shot:
            return short(named_shot(line, shot))
        shots = [few_parts(one) for one in line["shots"]]
        return short(
            few_parts({key: line[key] for key in line if key != "format"}) | {"shots": shots}
        )

    @server.tool(annotations=SPEAK)
    async def change_shots(changes: ShotChanges) -> str:
        """Changes fields of the shots of the showcase tour you name, and leaves every other shot
        as it is. Each change names its `shot` by the id from camera_line, says `why` in one short
        sentence, and sets only the fields that change, as for suggest_tour: `title`, `words`,
        `parts`, `from`, `move`, `step`, `camera` (from `start` to `end`, with `follow`, or a walk
        with `points` and `eye`), `transition`, `seeThrough` and `seconds`, and `start`, the second
        of the cycle at which it starts, in loop number `cycle`. `hides` is the whole list of parts
        this shot alone leaves out of its picture, and `shows` of those that it shows though the
        whole tour hides them: for every shot at once, use hide_in_tour. Null clears `words`,
        `parts`, `step`, `seeThrough`, `hides`, `shows` or `camera`, which hands the camera back to
        Kinemate. A shot may not cover another: shorten or move that one in the same call. To make a
        shot closer, move its camera toward its target and keep the target. The engineer may be
        asked to accept each change first: this waits for that."""
        line = read_line()
        edits, checks = [], []
        for one in changes:
            shot = named_shot(line, one.get("shot"))
            fields = {key: value for key, value in one.items() if key not in ("shot", "why")}
            edits.append({"id": shot["id"], "shot": fields})
            checks.append((f"shot {shot['number']}", set_on(shot, fields)))
        whys = dict.fromkeys(str(one.get("why", "")).strip() for one in changes)
        return await film(edits, checks, " ".join(why for why in whys if why))

    @server.tool(annotations=SPEAK)
    async def add_shot(shot: NewShot, why: str) -> str:
        """Adds one shot to the showcase tour, with its `title`, its `seconds`, and the `start` in
        the cycle at which it starts or the `step` it waits for, and any other field as for
        change_shots. The film cuts to it unless its `transition` says otherwise. Put it where the
        camera line has a gap, or shorten its neighbours first. Say `why` in one short sentence.
        For a camera that walks in like a visitor, give `camera` its `points` and `eye`: read
        tour_guide first."""
        read_line()
        fields = {key: value for key, value in shot.items() if value is not None}
        edit = {"id": f"k{uuid4().hex[:8]}", "shot": fields}
        return await film([edit], [("the new shot", fields)], why)

    @server.tool(annotations=SPEAK)
    async def remove_shot(shot: str, why: str) -> str:
        """Takes one shot out of the showcase tour, by its id from camera_line. Say `why` in one
        short sentence. The film skips the stretch it leaves."""
        gone = named_shot(read_line(), shot)
        return await film([{"id": gone["id"], "shot": None}], [], why)

    @server.tool(annotations=SPEAK)
    async def hide_in_tour(
        why: str, hide: list[str] | None = None, show: list[str] | None = None
    ) -> str:
        """Leaves parts out of the film of the showcase tour, in every shot, or brings them back
        into it: the paths to `hide` and those to `show` again, copied from the tools. The path of a
        sub-assembly stands for all parts in it. The machine keeps them: only the film changes. For
        one shot alone, set its `hides` or `shows` with change_shots. Say `why` in one short
        sentence. The engineer may be asked to accept it first: this waits for that."""
        read_line()
        hiding = {key: list(paths) for key, paths in (("hide", hide), ("show", show)) if paths}
        if not hiding:
            raise ToolError("Nothing changed: name the parts to `hide`, or to `show` again.")
        unknown = [one for paths in hiding.values() for one in paths if one not in machine().nodes]
        if unknown:
            raise ToolError(
                f'Nothing changed: "{unknown[0]}" is no path in the part list. Copy paths from the '
                "tools."
            )

        def after() -> str:
            now = few_parts({"hides": read_line().get("hides", [])})
            return json.dumps(now, ensure_ascii=False)

        content = {"why": why.strip() or "No reason given.", "hiding": hiding}
        return await change(content, "Done. The film of the engineer's tour shows it now.", after)

    @server.tool(annotations=SPEAK)
    async def ask_to_change_approved(step: str, change: ApprovedChange, why: str) -> str:
        """Asks the engineer to allow one change to a step they approved: its `time`, `to`,
        `profile` or `at`, the `axis`, `origin` (a turn's) or `travel` of the group a move step
        moves, or `remove` it. Say `why` in one short sentence. Waits for Allow or Deny. After
        Allow, make exactly that change with change_steps, submit_proposal or remove_step."""
        cycle = read_cycle()
        approved = cycle.approved.get(step)
        if approved is None:
            raise ToolError(f'Step "{step}" isn\'t approved: change it with change_steps.')
        keys = set(change)
        removes = change.get("remove")
        if not keys or removes is False or (removes and keys != {"remove"}):
            raise ToolError(
                'Ask for one change: "time", "to", "profile", "at", "axis", "origin" or '
                '"travel", or {"remove": true}.'
            )
        if approved["do"] != "move" and "profile" in keys:
            raise ToolError(f'Step "{step}" is no move: it has no "profile".')
        if approved["do"] != "pass" and "at" in keys:
            raise ToolError(f'Step "{step}" is no pass: it has no "at".')
        group = next((g for g in cycle.saved["groups"] if g["id"] == approved.get("group")), None)
        if keys & set(cycles.SHAPE) and group is None:
            raise ToolError(
                f'Step "{step}" moves no group: it has no "axis", "origin" or "travel".'
            )
        if "origin" in keys and group is not None and group["kind"] != "turn":
            raise ToolError(f'"{group["id"]}" is a slide: it has no "origin".')
        asked = cycles.approved_ask(approved, change, cycle.saved, why.strip())
        if (problem := shape_problem("ApprovedAsk", asked)) is not None:
            raise ToolError(f"This change can't be asked for: {problem}")
        # The checks of the shape that JSON Schema can't write.
        if too_long(change.get("profile")):
            raise ToolError(f"This change can't be asked for: {TOO_LONG}.")
        if "axis" in keys and not any(change["axis"]):
            raise ToolError(f"This change can't be asked for: its axis {ZERO}.")
        if (problem := cycles.never_fits(approved, change, group)) is not None:
            raise ToolError(f"This change can't be asked for: {problem}")
        answer = await ask_for(Path(request["questions"]), asked, request["answerWithin"])
        if answer == ALLOW:
            allowances[step] = {"change": change, "at": approved["approved"]["at"]}
            return (
                "The engineer allowed it. Now make exactly that change with change_steps, "
                "submit_proposal (for its group) or remove_step."
            )
        if answer is None or answer == "Deny":
            return "The engineer kept this step as it is. Skip it."
        return f"The engineer kept this step as it is, and said: {answer}"

    return server


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="kinemate-toolbox",
        description="Answer Claude's questions about one machine module, as an MCP server on "
        "standard input and output.",
    )
    parser.add_argument("folder", type=Path, help="the run folder that holds request.json")
    args = parser.parse_args(argv)
    try:
        request = read_request(args.folder)
    except (OSError, ValueError) as error:
        sys.exit(f"The tool box can't start: {error}")
    watch_heartbeat(Path(request["beat"]))
    make_server(request).run("stdio")
