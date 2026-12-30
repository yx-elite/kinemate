import { readFile } from "node:fs/promises";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { readTestQuestion } from "./read-errors.ts";
import { RECORDING, RUN_RECORDING, readRecording, recorder } from "./recording.ts";
import { TOOLBOX } from "../tools.ts";
import { PREFIX, RunReader } from "./reader.ts";
import { CLAUDE_WEB } from "./run.ts";

describe("recorder", () => {
  it("drops ids, paths, account details, skill names and the plan's usage share, and keeps what Kinemate reads", () => {
    const init = {
      type: "system",
      subtype: "init",
      session_id: "4f9c2d1e-8a7b-4c3d-9e2f-0a1b2c3d4e5f",
      cwd: "/Users/jane/tmp/x",
      memory_paths: { auto: "/Users/jane/.claude" },
      claude_code_version: "2.1.337",
      apiKeySource: "none",
      tools: [],
      skills: ["design"],
    } as unknown as SDKMessage;
    const limit = {
      type: "rate_limit_event",
      uuid: "11111111-2222-4333-8444-555555555555",
      rate_limit_info: { status: "rejected", resetsAt: 1796722200, rateLimitType: "five_hour", utilization: 0.42, overageDisabledReason: "org_level_disabled_until" },
    } as unknown as SDKMessage;

    const keep = recorder();
    expect(keep(init)).toEqual({ type: "system", subtype: "init", claude_code_version: "2.1.337", apiKeySource: "none", tools: [] });
    expect(keep(limit)).toEqual({ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1796722200, rateLimitType: "five_hour" } });
  });
});

describe("recorder in a run", () => {
  it("keeps tool uses and tokens, drops the words of tool answers, and pairs short ids", () => {
    const usage = { input_tokens: 3, output_tokens: 40, cache_read_input_tokens: 900, cache_creation_input_tokens: 0, service_tier: "standard" };
    const use = { type: "tool_use", id: "toolu_01AbC", name: "mcp__kinemate__overview", input: {}, caller: { type: "direct" } };
    const said = { type: "assistant", message: { id: "msg_01XyZ", model: "claude-opus-5-5", usage, content: [use] }, session_id: "s" } as unknown as SDKMessage;
    const answered = { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "toolu_01AbC", content: "Frame (SUB): 1 copy", is_error: false }] } } as unknown as SDKMessage;
    const keep = recorder();

    expect(keep(said)).toEqual({
      type: "assistant",
      message: { id: "m1", model: "claude-opus-5-5", usage: { input_tokens: 3, output_tokens: 40, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 }, content: [{ type: "tool_use", id: "t2", name: "mcp__kinemate__overview", input: {} }] },
    });
    expect(keep(answered)).toEqual({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t2", is_error: false }] } });
  });
});

describe.each([["test question", RECORDING], ["run", RUN_RECORDING]])("the recorded %s", (_, file) => {
  it("holds nothing personal: no email, id, home folder or usage share", async () => {
    const text = await readFile(file, "utf8");
    expect(text).not.toMatch(/@[\w-]+\./);
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
    expect(text).not.toMatch(/[\\/](Users|home)[\\/]/);
    expect(text).not.toMatch(/utilization|session_id|uuid|msg_|toolu_/);
  });
});

describe("the recorded real run on the test conveyor", () => {
  it("still reads into the right events. A Claude Code update that changes its messages fails here", async () => {
    const reader = new RunReader();
    const events = (await readRecording(RUN_RECORDING)).flatMap((message) => reader.read(message));
    const tools = events.filter((event) => event.type === "tool");
    const ends = new Set(events.flatMap((event) => (event.type === "tool-end" ? [event.id] : [])));

    expect(reader.ending).toEqual({ end: "done" });
    expect(tools.length).toBeGreaterThan(5);
    expect(tools.every((tool) => ends.has(tool.id))).toBe(true);
    // It may look at its cycle once more after that.
    expect(tools.map((tool) => tool.words)).toContain("Submitting the detected motion");
    expect(reader.cost()).toMatchObject({ usdExact: true });
    expect(reader.cost().tokens.out).toBeGreaterThan(0);
  });

  it("shows Claude Code really started sealed: the tool box connected, the web, and no other tools", async () => {
    const init = (await readRecording(RUN_RECORDING)).find((message) => message.type === "system" && message.subtype === "init");
    expect(init).toMatchObject({ mcp_servers: [{ name: TOOLBOX, status: "connected" }], apiKeySource: "none" });
    // The recording may hold a tool the tool box has no more, so this only asks whose each tool is.
    const others = (init as { tools: string[] }).tools.filter((tool) => !CLAUDE_WEB.includes(tool) && !tool.startsWith(PREFIX));
    expect(others).toEqual([]);
  });
});

describe("the recorded real test question", () => {
  it("still reads as a tick. A Claude Code update that changes its answer fails here", async () => {
    const outcome = readTestQuestion(await readRecording(RECORDING), "claude-code");
    expect(outcome).toMatchObject({ ok: true, answer: "ready" });
  });

  it("shows Claude Code really started sealed: no tools and no MCP servers", async () => {
    const init = (await readRecording(RECORDING)).find((message) => message.type === "system" && message.subtype === "init");
    expect(init).toMatchObject({ tools: [], mcp_servers: [], apiKeySource: "none" });
  });


});
