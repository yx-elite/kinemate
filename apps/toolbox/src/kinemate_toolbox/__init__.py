"""Kinemate's tool box: an MCP server that lets Claude look at one machine module, ask the engineer,
hand in a proposal of what moves, change single steps of the cycle, show steps on the timeline and
name the parts that hide a step's move.

Claude Code starts it for one run as `python -m kinemate_toolbox <run folder>`. The run folder holds
request.json (the ToolboxRequest shape in packages/schema). See docs/ai-runs.md.
"""

from __future__ import annotations

import argparse
import json
import sys
from functools import cache
from pathlib import Path
from typing import Annotated, Any

from kinemate_worker.messages import write_json
from kinemate_worker.shapes import SCHEMAS, shape_problem
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import WithJsonSchema

from . import cycle as cycles
from . import proposal as proposals
from .machine import Machine
from .proposal import _number
from .run_folder import (
    ALLOW,
    CHANGE_ACCEPTED,
    CHANGE_REJECTED,
    ask,
    ask_for,
    hand_change,
    watch_heartbeat,
)

LOOK = ToolAnnotations(readOnlyHint=True, idempotentHint=True, openWorldHint=False)
SPEAK = ToolAnnotations(readOnlyHint=False, destructiveHint=False, openWorldHint=False)


@cache
def _proposal_shape() -> dict[str, Any]:
    """The Proposal shape, so Claude sees every field it must fill in. Without `allowed`, which only
    the tool box writes."""
    shape = json.loads((SCHEMAS / "Proposal.schema.json").read_text(encoding="utf-8"))
    shape["properties"].pop("allowed", None)
    return {key: value for key, value in shape.items() if key not in ("$schema", "title")}


def _step_shape() -> dict[str, Any]:
    """One step of the cycle, as a proposal has it."""
    return _proposal_shape()["properties"]["cycle"]["items"]


def _change_shape() -> dict[str, Any]:
    """A change to one step: its name, why, and the fields to change."""
    move = _step_shape()["oneOf"][0]["properties"]
    fields = {key: move[key] for key in cycles.EDITABLE}
    return {
        "type": "object",
        "properties": {
            "step": {"type": "string"},
            "why": {"type": "string", "minLength": 1},
            **fields,
        },
        "required": ["step", "why"],
        "additionalProperties": False,
    }


def _approved_change_shape() -> dict[str, Any]:
    """A change to an approved step the engineer must allow first, or its removal."""
    move = _step_shape()["oneOf"][0]["properties"]
    return {
        "type": "object",
        "properties": {
            "time": move["time"],
            "to": move["to"],
            "profile": move["profile"],
            "remove": {"type": "boolean"},
        },
        "additionalProperties": False,
    }


Proposal = Annotated[dict[str, Any], WithJsonSchema(_proposal_shape())]
Step = Annotated[dict[str, Any], WithJsonSchema(_step_shape())]
StepChanges = Annotated[
    list[dict[str, Any]], WithJsonSchema({"type": "array", "items": _change_shape(), "minItems": 1})
]
ApprovedChange = Annotated[dict[str, Any], WithJsonSchema(_approved_change_shape())]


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

    @server.tool(annotations=SPEAK)
    async def ask_engineer(question: str, options: list[str] | None = None) -> str:
        """Asks the engineer one short question that the part list can't settle, such as how far a
        cylinder travels. Give the likely answers in `options`. Waits for the answer, up to 30
        minutes."""
        return await ask(
            Path(request["questions"]), question, options or [], request["answerWithin"]
        )

    # The changes to approved steps the engineer allowed in this run, by step name.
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
        allowed: list[str] = []
        if cycle is not None and cycle.saved is not None and not problems:
            allowed = cycle.allowed(proposal)
            problems = cycles.approval_problems(cycle.saved["steps"], proposal["cycle"], allowed)
        if problems:
            listed = "\n".join(f"- {problem}" for problem in problems[: proposals.MOST])
            raise ToolError(f"{refused}\n{listed}")
        if allowed:
            proposal["allowed"] = sorted(allowed)
        return proposal

    def hand_in(proposal: dict[str, Any], cycle: cycles.Cycle | None, refused: str) -> None:
        """Checks a whole draft and writes it for the helper, which saves it as a proposal."""
        write_json(Path(request["proposal"]), checked(proposal, cycle, refused))

    async def change(content: dict[str, Any], done: str) -> str:
        """Hands a change to the saved motion to the helper and waits until the engineer accepted
        or rejected it, or until it is in, when they don't ask first."""
        answer = await hand_change(Path(request["questions"]), content, request["answerWithin"])
        if answer == CHANGE_ACCEPTED:
            return done
        if answer == CHANGE_REJECTED:
            return "The engineer rejected this change."
        if answer is None:
            return "No answer came in time, so nothing changed."
        return f"Nothing changed: {answer}"

    @server.tool(annotations=SPEAK)
    def submit_proposal(proposal: Proposal) -> str:
        """Hands in what moves and a first draft of the cycle, in the drawing's own axes, in mm.

        belts: each belt, its parts, `direction` (the way it carries things) and `surface` (the
        height of its top along the up axis). groups: parts that move together. A "slide" moves
        along `axis` by up to `travel` mm; a "turn" turns about `axis` through `origin` by up to
        `travel` degrees; `modelledAt` is where the drawing shows it, from 0 to `travel`: for a
        cylinder, how far its rod is out of its body, not how high what it lifts stands. A
        "carried" group, such as pallets, rides `on` a belt. stations: where the machine works on
        what it carries. cycle: the steps in order. A step moves a group `to` a place or runs a
        belt, and starts first, `after` another step ends or `with` it, then `wait` seconds. Each
        group starts the cycle where the drawing shows it (`modelledAt`).
        Every finding says why (`evidence`) and how `sure` you are. Steps the engineer approved
        must stay as they are but for their start. A wrong proposal comes back with what to fix;
        hand it in again. To change a few steps, use change_steps, add_step or remove_step."""
        cycle = read_cycle() if "motion" in request else None
        hand_in(proposal, cycle, "Not handed in. Fix these, then hand it in again:")
        return "Handed in. Kinemate shows it to the engineer now."

    @server.tool(annotations=LOOK)
    def cycle() -> dict[str, Any]:
        """The machine's cycle as the engineer sees it now: each step, when it starts and ends, and
        whether the engineer approved it. Read it before you change steps: the engineer may have
        approved or changed some since."""
        return read_cycle().summary()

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
        if not steps:
            return "Nothing changed: the steps are like that already."
        content: dict[str, Any] = {"why": why.strip() or "No reason given.", "steps": steps}
        if "allowed" in draft:
            content["allowed"] = draft["allowed"]
        return await change(content, "Done. It is on the engineer's timeline now.")

    @server.tool(annotations=SPEAK)
    async def change_steps(changes: StepChanges) -> str:
        """Changes fields of the steps you name and leaves every other step as it is: `start`,
        `time` (seconds), `to` (mm or degrees) or `profile` (how it speeds up and slows down).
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
        """Adds one step to the cycle, with its own new name."""
        return await edit(
            lambda cycle: cycles.add_step(cycle.draft, step), str(step.get("why", ""))
        )

    @server.tool(annotations=SPEAK)
    async def remove_step(step: str, why: str = "") -> str:
        """Takes one step out of the cycle, and says `why` in one short sentence. Steps that wait
        for it must wait for another first."""
        return await edit(lambda cycle: cycles.remove_step(cycle.draft, step, cycle), why)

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
        return f"Playing {_number(start)} to {_number(until)} s on the page."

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

    @server.tool(annotations=SPEAK)
    async def ask_to_change_approved(step: str, change: ApprovedChange, why: str) -> str:
        """Asks the engineer to allow one change to a step they approved: its `time`, `to` or
        `profile`, or `remove` it. Say `why` in one short sentence. Waits for Allow or Deny. After
        Allow, make exactly that change with change_steps or remove_step."""
        cycle = read_cycle()
        approved = cycle.approved.get(step)
        if approved is None:
            raise ToolError(f'Step "{step}" isn\'t approved: change it with change_steps.')
        keys = set(change)
        removes = change.get("remove")
        if not keys or removes is False or (removes and keys != {"remove"}):
            raise ToolError('Ask for one change: "time", "to" or "profile", or {"remove": true}.')
        if approved["do"] == "run" and keys & {"to", "profile"}:
            raise ToolError(f'Step "{step}" runs a belt: only its time can change.')
        things = [*cycle.saved["belts"], *cycle.saved["groups"]]
        question = (
            f'Kinora asks to change a step you approved, "{cycles.step_words(approved, things)}": '
            f"{cycles.change_words(approved, change, cycle.saved['groups'])}. {why.strip()}"
        )
        answer = await ask_for(Path(request["questions"]), question, request["answerWithin"])
        if answer == ALLOW:
            allowances[step] = change
            return (
                "The engineer allowed it. Now make exactly that change with change_steps or "
                "remove_step."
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
