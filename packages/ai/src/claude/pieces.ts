import type { SDKPartialAssistantMessage } from "@anthropic-ai/claude-agent-sdk";
import type { Tool } from "../tools.ts";
import { toolOf } from "./reader.ts";

/**
 * Reads the small pieces a message comes in while Claude writes it. They make no event: the whole
 * message does, once it is done. They only say that Claude is at work, and on which tool's input. A
 * minute of writing sends about a thousand of them, so each one gets no more than a look.
 */
export class PieceReader {
  /** The tool whose input is being written, from the start of its block on. */
  private tool?: Tool;

  /**
   * What `event` says: undefined for one with nothing new in it, such as an empty piece or the end of a
   * block, which a Claude Code that hangs may send too. Else the `tool` whose input it is a piece of, if any.
   */
  read(event: SDKPartialAssistantMessage["event"]): { tool?: Tool } | undefined {
    if (event.type === "content_block_start") this.tool = event.content_block.type === "tool_use" ? toolOf(event.content_block.name) : undefined;
    if (event.type !== "content_block_delta") return undefined;
    const { delta } = event;
    if (delta.type === "input_json_delta") return delta.partial_json ? { tool: this.tool } : undefined;
    return (delta.type === "text_delta" && delta.text) || (delta.type === "thinking_delta" && delta.thinking) ? {} : undefined;
  }
}
