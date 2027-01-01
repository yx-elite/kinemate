"""The engineer's messages while Kinora works: each goes to the AI at the top of a tool's answer.
See "A message while Kinora works" in docs/ai-runs.md."""

from __future__ import annotations

import json
import sys
import time
from collections.abc import Callable
from contextlib import suppress
from functools import partial
from pathlib import Path
from typing import Any

from kinemate_worker.messages import while_busy, write_json
from kinemate_worker.shapes import shape_problem
from mcp.server.mcpserver import Context, MCPServer
from mcp.types import CallToolResult, TextContent

KIND = ".message.json"


class ToolBox(MCPServer):
    """An MCP server whose every good answer may carry what the engineer wrote meanwhile.

    It is done here, once for all tools, so a new tool needs nothing of its own for it:

    - No answer has a structured copy. Claude Code shows the AI only that copy when there is one, so
      a message beside it would never be seen.
    - The run's `mark` stands in an answer only where the tool box put it. So no text from a STEP
      file, not even one Kinora wrote into the motion before, can pass for the engineer.
    """

    def __init__(self, name: str, *, folder: Path, mark: str | None, **how: Any) -> None:
        super().__init__(name, **how)
        self._folder = folder
        self._mark = mark

    def add_tool(self, fn: Callable[..., Any], *args: Any, **how: Any) -> None:
        super().add_tool(fn, *args, **{**how, "structured_output": False})

    async def call_tool(
        self, name: str, arguments: dict[str, Any], context: Context | None = None
    ) -> Any:
        """Calls a tool. One that fails raises here, so its answer never carries a message: a
        program may cut or reword a failure, and the message would be lost. The next answer has
        it."""
        result = await super().call_tool(name, arguments, context)
        if self._mark is None or not isinstance(result, CallToolResult) or result.is_error:
            return result
        for block in result.content:
            if isinstance(block, TextContent):
                block.text = block.text.replace(self._mark, "")
        told = "\n\n".join(framed(text, self._mark) for text in _take(self._folder, name))
        if told:
            # First, as a program may cut the end of a long answer.
            result.content.insert(0, TextContent(type="text", text=told))
        return result


def framed(text: str, mark: str) -> str:
    """The engineer's message `text` as the AI gets it, between two lines with the run's mark."""
    return f"[{mark}] The engineer writes while you work:\n{text}\n[{mark}] End of their message."


def _take(folder: Path, tool: str) -> list[str]:
    """Takes every message that waits, in the order the helper gave them, for the answer of `tool`.

    The helper may take one back at the same moment, such as for an edit. Whoever makes the claim
    file first has it: making a new file is one step on every system, and only one can. With the
    receipt the helper knows which answer the message went out in, and waits until the AI program
    has that answer.

    The tool did its work already, so nothing that goes wrong here may fail its answer. A message
    whose files another program holds stays for the next answer, and so do those behind it."""
    texts = []
    for file in sorted(folder.glob(f"*{KIND}"), key=_number):
        name = file.name.removesuffix(KIND)
        claim = folder / f"{name}.claim"
        try:
            if claim.exists():
                continue
            message = json.loads(while_busy(partial(file.read_text, encoding="utf-8")))
            problem = shape_problem("ToolboxMessage", message)
            if problem is not None:
                print(f"{file.name} doesn't fit its shape: {problem}", file=sys.stderr)
                continue
            claim.open("x").close()
        except FileExistsError:
            continue
        except ValueError as error:
            print(f"{file.name} is damaged: {error}", file=sys.stderr)
            continue
        except OSError as error:
            print(f"{file.name} can't be read now: {error}", file=sys.stderr)
            break
        receipt = {"format": 1, "tool": tool, "at": time.time() * 1000}
        try:
            write_json(folder / f"{name}.receipt.json", receipt)
        except OSError as error:
            print(f"{file.name} gets no receipt now: {error}", file=sys.stderr)
            with suppress(OSError):
                while_busy(claim.unlink)
            break
        texts.append(message["text"])
    return texts


def _number(file: Path) -> int:
    """The number in a message's file name, such as 12 in m12.message.json."""
    return int(file.name.removesuffix(KIND).removeprefix("m"))
