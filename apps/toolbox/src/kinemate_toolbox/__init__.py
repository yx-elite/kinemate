"""Kinemate's tool box: an MCP server that lets Claude look at one machine module.

Claude Code starts it for one run as `python -m kinemate_toolbox <run folder>`. The run folder holds
request.json (the ToolboxRequest shape in packages/schema). See docs/ai-runs.md.
"""

from __future__ import annotations

import argparse
import json
import sys
from functools import cache
from pathlib import Path
from typing import Any

from kinemate_worker.shapes import shape_problem
from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations

from .machine import Machine

LOOK = ToolAnnotations(readOnlyHint=True, idempotentHint=True, openWorldHint=False)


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
    make_server(request).run("stdio")
