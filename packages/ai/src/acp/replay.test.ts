import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RunEvent } from "@kinemate/schema";
import { afterAll, describe, expect, it } from "vitest";
import type { Run, RunSettings } from "../adapter.ts";
import { sessionOf } from "../chat-so-far.ts";
import { contractTranscripts } from "../testing/contract.ts";
import { cleanUpTurns, playTurn } from "./test-helpers.ts";

// Real turns of Antigravity 1.5.25 on the test conveyor (scripts/record-turn.ts), played back to the
// adapter: every frame Kinemate sends must still be what agy heard then.

const RECORDINGS = fileURLToPath(new URL("../../test/acp/", import.meta.url));
afterAll(cleanUpTurns);

async function replay(file: string, more: Partial<RunSettings> = {}, onEvent?: (event: RunEvent, run: Run) => void) {
  const { fake, ...turn } = await playTurn("antigravity", path.join(RECORDINGS, file), more, onEvent);
  expect(await fake.mismatch()).toBeNull();
  return { ...turn, used: await fake.used() };
}

const tools = (events: RunEvent[]) => events.filter((event) => event.type === "tool");

describe("real Antigravity 1.5.25 turns, played back", () => {
  it("finds what moves on the conveyor: 34 tools, the tokens agy said, and a session to go on from", async () => {
    const { events, end, used } = await replay("antigravity-1.5.25-find.ndjson");
    expect(used?.used).toBe(used?.total);
    expect(end).toMatchObject({ end: "done", tokens: { in: 112787, cacheRead: 1026651 }, usdExact: false });
    expect(tools(events)).toHaveLength(34);
    expect(tools(events).every((event) => event.type === "tool" && event.words.length > 0)).toBe(true);
    expect(events.filter((event) => event.type === "text").length).toBeGreaterThan(0);
    expect(events).toContainEqual(expect.objectContaining({ type: "session", id: "session-1" }));
  }, 60_000);

  it("stops in the middle of a tool: it asks agy to cancel, then ends it", async () => {
    // As the recorder did: Stop on the third tool.
    let count = 0;
    const { events, end, sent } = await replay("antigravity-1.5.25-stop.ndjson", {}, (event, run) => event.type === "tool" && ++count === 3 && void run.stop());
    expect(end.end).toBe("stopped");
    // As in the recording, the last frame is `session/cancel`. The fake may be gone before it reads it.
    expect(sent.at(-1)).toMatchObject({ method: "session/cancel", params: { sessionId: "session-1" } });
    expect(tools(events)).toHaveLength(3);
  });

  it("goes on from the session of the first turn with session/resume", async () => {
    const before = { usd: 0, models: {} };
    const { events, end, used } = await replay("antigravity-1.5.25-resume.ndjson", { resume: "session-1", before, fresh: "The chat so far: …", message: "Which part is the first stopper?" });
    expect(used?.used).toBe(used?.total);
    expect(end).toMatchObject({ end: "done", tokens: { in: 3218 } });
    expect(events).toContainEqual(expect.objectContaining({ type: "text", text: expect.stringContaining("Stopper Unit (SUB):1") }));
    expect(tools(events)).toHaveLength(0);
  });
});

// Real turns of OpenCode on a stand-in model, from the contract's recordings.
const recorded = await contractTranscripts(path.join(RECORDINGS, "contract"));

// Each costs $0.00084, which OpenCode tells for the whole session, once, after everything it had to say.
describe("what an OpenCode turn costs", () => {
  it("still shows Kinora's answer when it is more than the spending limit", async () => {
    const { events, end } = await playTurn("opencode", recorded("opencode", "one turn"), { spendingLimitUsd: 0.0005 });
    expect(end.end).toBe("spending-limit");
    expect(events).toContainEqual(expect.objectContaining({ type: "text", text: "A stopper rises 25 mm." }));
  });

  it("isn't counted again in the next turn after a stop at the spending limit", async () => {
    const first = await playTurn("opencode", recorded("opencode", "two turns"), { spendingLimitUsd: 0.0005 });
    expect(first.end).toMatchObject({ end: "spending-limit", usd: 0.00084 });
    // As the helper does: the next turn goes on from the session the chat holds.
    const session = sessionOf(first.events);
    const second = await playTurn("opencode", recorded("opencode", "two turns-2"), { resume: session?.id, before: session?.total, fresh: "The chat so far: …", spendingLimitUsd: 0.001 });
    expect(second.end.usd).toBeCloseTo(0.00084, 9);
    expect(second.end.end).toBe("done");
  });

  /** A recorded turn that cost nothing, as if it had cost `usd`. */
  async function costing(scenario: string, usd: number): Promise<object[]> {
    const [, ...lines] = (await readFile(recorded("opencode", scenario), "utf8")).trim().split("\n");
    const free = '"cost":{"amount":0,';
    expect(lines.filter((line) => line.includes(free))).toHaveLength(1);
    return lines.map((line) => JSON.parse(line.replace(free, `"cost":{"amount":${usd},`)) as object);
  }

  it("is known to the next turn after you stopped it, or after it failed", async () => {
    const stopped = await playTurn("opencode", await costing("stop", 0.25), {}, (event, run) => event.type === "text" && run.stop());
    expect(stopped.end).toMatchObject({ end: "stopped", usd: 0.25 });
    expect(sessionOf(stopped.events)).toMatchObject({ id: "session-1", total: { usd: 0.25 } });
    const failed = await playTurn("opencode", await costing("failed", 0.25));
    expect(failed.end).toMatchObject({ end: "failed", usd: 0.25 });
    expect(sessionOf(failed.events)).toMatchObject({ id: "session-1", total: { usd: 0.25 } });
  });
});

describe("the quiet limit", () => {
  /** The recorded turn, with `updates` in place of its answer, one each `everyMs`. */
  async function saying(updates: object[], everyMs: number): Promise<object[]> {
    const lines = (await readFile(recorded("opencode", "one turn"), "utf8")).trim().split("\n").slice(1).map((line) => JSON.parse(line) as { label?: string });
    const at = lines.findIndex(({ label }) => label === "session/update agent_message_chunk");
    const said = updates.map((update) => ({ type: "receive", label: "said", afterMs: everyMs, frame: { jsonrpc: "2.0", method: "session/update", params: { sessionId: "session-1", update } } }));
    return [...lines.slice(0, at), ...said, ...lines.slice(at).filter(({ label }) => label !== "session/update agent_message_chunk")];
  }
  const piece = (sessionUpdate: string, text: string) => ({ sessionUpdate, content: { type: "text", text } });

  it("never stops a program that goes on writing or thinking, however long the message", async () => {
    const pieces = Array.from({ length: 10 }, (_, at) => piece(at < 5 ? "agent_thought_chunk" : "agent_message_chunk", `${at} `));
    const { events, end } = await playTurn("opencode", await saying(pieces, 500), { quietLimitMs: 3500 });
    expect(end.end).toBe("done");
    expect(events).toContainEqual({ type: "text", text: "5 6 7 8 9" });
  }, 20_000);

  it("stops a program that only shows it is still there", async () => {
    const signs = [piece("agent_message_chunk", ""), piece("agent_thought_chunk", ""), { sessionUpdate: "usage_update", used: 1200, size: 200_000 }, { sessionUpdate: "session_info_update", title: "Stoppers" }];
    const { end } = await playTurn("opencode", await saying(Array.from({ length: 10 }, () => signs).flat(), 200), { quietLimitMs: 1000 });
    expect(end.end).toBe("time-limit");
  }, 20_000);
});
