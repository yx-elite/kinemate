"""Kinemate's tool box: an MCP server that lets Claude look at one machine module, ask the engineer,
hand in a proposal of what moves and change single steps of the cycle.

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
from .run_folder import ALLOW, ask, ask_for, watch_heartbeat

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
        or 'SMC'. One row per different part, with every copy's path."""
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

    def hand_in(proposal: dict[str, Any], cycle: cycles.Cycle | None, refused: str) -> None:
        """Checks a whole draft, the engineer's approvals too, and writes it for the helper."""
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
        write_json(Path(request["proposal"]), proposal)

    @server.tool(annotations=SPEAK)
    def submit_proposal(proposal: Proposal) -> str:
        """Hands in what moves and a first draft of the cycle, in the drawing's own axes, in mm.

        belts: each belt, its parts, `direction` (the way it carries things) and `surface` (the
        height of its top along the up axis). groups: parts that move together. A "slide" moves
        along `axis` by up to `travel` mm; a "turn" turns about `axis` through `origin` by up to
        `travel` degrees; `modelledAt` is where the drawing shows it, from 0 to `travel`. A
        "carried" group, such as pallets, rides `on` a belt. stations: where the machine works on
        what it carries. cycle: the steps in order. A step moves a group `to` a place or runs a
        belt, and starts first, `after` another step ends or `with` it, then `wait` seconds.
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

    def edit(make: Any) -> str:
        cycle = read_cycle()
        if cycle.draft is None:
            raise ToolError("There is no cycle yet. Find what moves and hand in a proposal first.")
        try:
            draft = make(cycle)
        except cycles.CycleError as problem:
            raise ToolError(str(problem)) from None
        hand_in(draft, cycle, "Nothing changed. Fix these, then try again:")
        return "Done. The engineer sees it on the timeline as your draft."

    @server.tool(annotations=SPEAK)
    def change_steps(changes: StepChanges) -> str:
        """Changes fields of the steps you name and leaves every other step as it is: `start`,
        `time` (seconds), `to` (mm or degrees) or `profile` (how it speeds up and slows down).
        Each change names its `step` and says `why`. Use this to fix single steps, never a whole
        new proposal. A step the engineer approved may only get a new start."""
        return edit(lambda cycle: cycles.change_steps(cycle.draft, changes, cycle))

    @server.tool(annotations=SPEAK)
    def add_step(step: Step) -> str:
        """Adds one step to the cycle, with its own new name."""
        return edit(lambda cycle: cycles.add_step(cycle.draft, step))

    @server.tool(annotations=SPEAK)
    def remove_step(step: str) -> str:
        """Takes one step out of the cycle. Steps that wait for it must wait for another first."""
        return edit(lambda cycle: cycles.remove_step(cycle.draft, step, cycle))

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
