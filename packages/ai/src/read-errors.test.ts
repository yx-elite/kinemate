import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { readTestQuestion } from "./read-errors.ts";

const assistant = (text: string, error?: string) =>
  ({ type: "assistant", message: { content: [{ type: "text", text }] }, error }) as unknown as SDKMessage;
const result = (fields: object) => ({ type: "result", subtype: "success", is_error: true, result: "", ...fields }) as SDKMessage;

describe("readTestQuestion", () => {
  it("finds a usage limit even after an error it doesn't know", () => {
    const messages = [
      assistant("Overloaded", "overloaded"),
      { type: "rate_limit_event", rate_limit_info: { status: "rejected" } } as SDKMessage,
    ];
    expect(readTestQuestion(messages, "claude-code")).toEqual({ ok: false, problem: "usage-limit", message: undefined });
  });

  it("gives Claude Code's own words for any other error", () => {
    const stopped = result({ subtype: "error_during_execution", errors: ["The model is busy. Try again."] });
    expect(readTestQuestion([assistant("Overloaded", "overloaded"), stopped], "api-key")).toEqual({
      ok: false,
      problem: "failed",
      message: "The model is busy. Try again.",
    });
  });

  it("uses what Claude Code printed when it sent no result", () => {
    expect(readTestQuestion([], "claude-code", "  Claude Code exited with code 1 ")).toEqual({
      ok: false,
      problem: "failed",
      message: "Claude Code exited with code 1",
    });
  });
});
