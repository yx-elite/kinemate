import type { SDKPartialAssistantMessage } from "@anthropic-ai/claude-agent-sdk";
import { expect, it } from "vitest";
import { PieceReader } from "./pieces.ts";

const event = (fields: object) => fields as SDKPartialAssistantMessage["event"];
const starts = (content_block: object) => event({ type: "content_block_start", index: 0, content_block });
const piece = (delta: object) => event({ type: "content_block_delta", index: 0, delta });

it("counts each piece with something in it as work, and names the tool whose input it is", () => {
  const pieces = new PieceReader();
  expect(pieces.read(starts({ type: "thinking", thinking: "" }))).toBeUndefined();
  expect(pieces.read(piece({ type: "thinking_delta", thinking: "The rod" }))).toEqual({});
  expect(pieces.read(starts({ type: "text", text: "" }))).toBeUndefined();
  expect(pieces.read(piece({ type: "text_delta", text: "It lifts." }))).toEqual({});
  pieces.read(starts({ type: "tool_use", id: "t1", name: "mcp__kinemate__submit_proposal", input: {} }));
  expect(pieces.read(piece({ type: "input_json_delta", partial_json: '{"steps"' }))).toEqual({ tool: { name: "submit_proposal", kind: "toolbox" } });
});

it("counts no empty piece, signature or other news: a Claude Code that hangs may send those too", () => {
  const pieces = new PieceReader();
  pieces.read(starts({ type: "tool_use", id: "t1", name: "mcp__kinemate__submit_proposal", input: {} }));
  for (const quiet of [
    piece({ type: "input_json_delta", partial_json: "" }),
    piece({ type: "text_delta", text: "" }),
    piece({ type: "thinking_delta", thinking: "" }),
    piece({ type: "signature_delta", signature: "abc" }),
    event({ type: "message_start" }),
    event({ type: "content_block_stop", index: 0 }),
    event({ type: "ping" }),
  ])
    expect(pieces.read(quiet), JSON.stringify(quiet)).toBeUndefined();
});
