"""Kinemate's tool box: an MCP server that lets Claude look at one machine module, ask the engineer
and hand in a proposal of what moves.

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

from . import proposal as proposals
from .machine import Machine
from .run_folder import ask, watch_heartbeat

LOOK = ToolAnnotations(readOnlyHint=True, idempotentHint=True, openWorldHint=False)
SPEAK = ToolAnnotations(readOnlyHint=False, destructiveHint=False, openWorldHint=False)


def _proposal_shape() -> dict[str, Any]:
    """The Proposal shape, so Claude sees every field it must fill in."""
    shape = json.loads((SCHEMAS / "Proposal.schema.json").read_text(encoding="utf-8"))
    return {key: value for key, value in shape.items() if key not in ("$schema", "title")}


Proposal = Annotated[dict[str, Any], WithJsonSchema(_proposal_shape())]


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
        Every finding says why (`evidence`) and how `sure` you are. A wrong proposal comes back
        with what to fix; hand it in again."""
        problems = proposals.check(proposal, machine().nodes)
        if problems:
            listed = "\n".join(f"- {problem}" for problem in problems)
            raise ToolError(f"Not handed in. Fix these, then hand it in again:\n{listed}")
        write_json(Path(request["proposal"]), proposal)
        return "Handed in. Kinemate shows it to the engineer now."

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
