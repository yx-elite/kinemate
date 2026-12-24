import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RunEvent } from "@kinemate/schema";
import { afterAll, describe, expect, it } from "vitest";
import type { Run, RunSettings } from "../adapter.ts";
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

// Real turns of OpenCode on a stand-in model, from the contract's recordings. Each costs $0.00084, which
// OpenCode tells for the whole session, once, after everything it had to say.
describe("an OpenCode turn that costs more than the spending limit", async () => {
  const recorded = await contractTranscripts(path.join(RECORDINGS, "contract"));

  it("still shows Kinora's answer", async () => {
    const { events, end } = await playTurn("opencode", recorded("opencode", "one turn"), { spendingLimitUsd: 0.0005 });
    expect(end.end).toBe("spending-limit");
    expect(events).toContainEqual(expect.objectContaining({ type: "text", text: "A stopper rises 25 mm." }));
  });
});
