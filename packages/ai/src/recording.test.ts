import { readdir } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { Recording, type RunEvent } from "@kinemate/schema";
import { describe, expect, it, vi } from "vitest";
import { startRecording } from "./recording.ts";
import { TWO_PART_PROPOSAL, writeRunFolder } from "./testing/index.ts";
import { scratchFolder } from "./testing/scratch.ts";

const tool = (id: string, name: string) => [
  { type: "tool", id, tool: name, words: `Using ${name}`, paths: [] },
  { type: "tool-end", id, failed: false },
];
const slower = { ...TWO_PART_PROPOSAL, cycle: [{ ...TWO_PART_PROPOSAL.cycle[0], time: 2 }] };
const RECORDING = Recording.parse({
  format: 1,
  sha256: "a".repeat(64),
  model: "a-model",
  before: [{ type: "text", text: "I look at the machine." }, ...tool("t1", "part_info")],
  question: "How fast?",
  ways: [
    { answer: "Fast", seconds: 800, after: [...tool("t2", "submit_proposal"), { type: "text", text: "I fix one thing." }, ...tool("t3", "submit_proposal"), { type: "text", text: "Fast it is." }], proposal: TWO_PART_PROPOSAL },
    { answer: "Slow", seconds: 900, after: [...tool("t4", "submit_proposal"), { type: "text", text: "Slow it is." }], proposal: slower },
  ],
});

async function played(playMs: number) {
  const events: RunEvent[] = [];
  const onProposal = vi.fn(async () => "p001");
  const folder = await writeRunFolder(await scratchFolder());
  const run = await startRecording(RECORDING, { python: "", folder, message: "", model: "", quietLimitMs: 60_000, onEvent: (event) => events.push(event), onProposal }, playMs);
  return { run, folder, events, onProposal, asked: () => vi.waitFor(() => expect(events.at(-1)?.type).toBe("question"), 5000), said: () => events.flatMap((event) => (event.type === "text" ? [event.text] : [])) };
}

describe("a recorded run", () => {
  it("asks its question, goes the way you answer, and saves what that run handed in", async () => {
    const { run, events, onProposal, asked, said } = await played(20);
    await asked();
    expect(events.at(-1)).toMatchObject({ question: "How fast?", options: ["Fast", "Slow"], recommended: ["Fast"] });
    await run.answer("q1", "Slow");
    expect(await run.ended).toMatchObject({ end: "done", usd: 0, tokens: { in: 0, out: 0 } });
    expect(said()).toEqual(["I look at the machine.", "Slow it is."]);
    expect(onProposal.mock.calls).toEqual([[slower]]);
    expect(events.some((event) => event.type === "cost")).toBe(false);
  });

  it("saves only what the run handed in last", async () => {
    const { run, events, onProposal, asked } = await played(20);
    await asked();
    await run.answer("q1", null);
    await run.ended;
    expect(onProposal.mock.calls).toEqual([[TWO_PART_PROPOSAL]]);
    const types = events.map((event) => event.type);
    expect(types.filter((type) => type === "proposal")).toHaveLength(1);
    expect(types.indexOf("proposal")).toBeGreaterThan(events.findIndex((event) => event.type === "tool-end" && event.id === "t3"));
  });

  it("goes to its end at once when you skip it, with the answer Kinora recommends", async () => {
    const { run, events, onProposal, said } = await played(10 * 60_000);
    run.skip();
    expect((await run.ended).end).toBe("done");
    expect(events).toContainEqual({ type: "answer", id: "q1", answer: "Fast" });
    expect(said().at(-1)).toBe("Fast it is.");
    expect(onProposal).toHaveBeenCalledOnce();
  });

  it("stops when you stop it, and saves nothing", async () => {
    const { run, folder, onProposal } = await played(10 * 60_000);
    run.stop();
    expect((await run.ended).end).toBe("stopped");
    expect(onProposal).not.toHaveBeenCalled();
    // Nothing is written once it ended, so its folder can go at once.
    const files = await readdir(folder, { recursive: true });
    await sleep(50);
    expect(await readdir(folder, { recursive: true })).toEqual(files);
  });
});
