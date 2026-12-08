import { readFile } from "node:fs/promises";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { readTestQuestion } from "./read-errors.ts";
import { keepWhatKinemateReads, RECORDING, readRecording } from "./recording.ts";

describe("keepWhatKinemateReads", () => {
  it("drops ids, paths, account details, skill names and usage numbers, and keeps what Kinemate reads", () => {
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

    expect(keepWhatKinemateReads(init)).toEqual({ type: "system", subtype: "init", claude_code_version: "2.1.337", apiKeySource: "none", tools: [] });
    expect(keepWhatKinemateReads(limit)).toEqual({ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1796722200, rateLimitType: "five_hour" } });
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

  it("holds nothing personal: no email, id, home folder or usage number", async () => {
    const text = await readFile(RECORDING, "utf8");
    expect(text).not.toMatch(/@[\w-]+\./);
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
    expect(text).not.toMatch(/[\\/](Users|home)[\\/]/);
    expect(text).not.toMatch(/utilization|session_id|uuid/);
  });
});
