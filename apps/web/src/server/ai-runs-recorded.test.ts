import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { TWO_PART_PROPOSAL } from "@kinemate/ai/testing";
import { listProposals, localDataFolder, readRevision, saveSettings, usagePath } from "@kinemate/workspace";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRuns } from "./ai-runs";
import { endLine, makeLine } from "./run-test-line";

// Every test makes a workspace on a real disk, which a slow computer takes seconds for.
vi.setConfig({ testTimeout: 20_000 });

let scratch: string;
let line: Awaited<ReturnType<typeof makeLine>>;
/** Kinemate with no AI connected. */
const runs = createRuns({ setup: () => Promise.reject(new Error("No AI is connected.")), forget: async () => {} });
const infeed = () => ({ root: line.root, moduleId: "infeed" });

beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), "km-recorded-"));
  line = await makeLine(scratch);
});
afterEach(() => endLine(scratch, runs));

/** Puts the guide on the module, with a sample whose recording is about the STEP file `sha256`. */
async function guideOn(sha256: string) {
  const folder = path.join(localDataFolder(), "library", "samples", "cell", "1");
  await mkdir(folder, { recursive: true });
  const way = { seconds: 340, after: [{ type: "tool", id: "t1", tool: "submit_proposal", words: "Handing in", paths: [] }, { type: "tool-end", id: "t1", failed: false }], proposal: TWO_PART_PROPOSAL };
  const recording = { format: 1, sha256, model: "a-model", before: [{ type: "text", text: "I look." }], question: "What?", ways: [{ ...way, answer: "One" }, { ...way, answer: "All" }] };
  await writeFile(path.join(folder, "recording.json"), JSON.stringify(recording));
  await saveSettings({ guide: { workspaceId: line.workspace, moduleId: "infeed", sample: "cell", done: ["look"], hidden: false } });
}

it("plays the sample's recorded run with no AI, and counts nothing as used", async () => {
  await guideOn((await readRevision(line.root, "infeed", "rev01"))!.sha256);
  const { id } = await runs.start(line.held, "", undefined, { recorded: true });
  runs.skip(infeed(), id);
  await vi.waitFor(async () => expect((await runs.news(infeed(), { after: 0 }))?.run?.ended).toBeTruthy(), 10_000);
  await runs.stopAll();
  const { events } = await runs.news(infeed(), { after: 0 });
  expect(events.at(0)).toMatchObject({ type: "turn", recorded: { seconds: 340, events: 3 } });
  expect(events.at(-1)).toMatchObject({ type: "end", end: "done", usd: 0 });
  expect(await listProposals(line.root, "infeed")).toHaveLength(1);
  expect(await readFile(usagePath(), "utf8").catch(() => "")).toBe("");
});

it("refuses when the recording is about another STEP file", async () => {
  await guideOn("b".repeat(64));
  await expect(runs.start(line.held, "", undefined, { recorded: true })).rejects.toThrow("The recording is not on this computer");
});
