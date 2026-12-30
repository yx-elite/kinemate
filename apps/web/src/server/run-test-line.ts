// eslint-disable-next-line no-restricted-imports -- only tests use this file, and their folders are their own
import { rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { FAKE_CLAUDE, fakeSessions, PYTHON, writeTwoPartMachine } from "@kinemate/ai/testing";
import { block, listOf } from "@kinemate/geometry/testing";
import { CACHE_RECIPE, MotionFile } from "@kinemate/schema";
import { addModule, createWorkspace, type HeldLock, importStep, modulePaths, publishCache, takeLock, updateRevision } from "@kinemate/workspace";
import { vi } from "vitest";
import type { Runs, Setup } from "./ai-runs";

/** The way to the AI in tests of its runs: the stand-in Claude Code, with the real tool box. */
export const fakeClaude = async (): Promise<Setup> => ({ connection: { kind: "claude-code", program: FAKE_CLAUDE }, python: PYTHON });

/**
 * For tests of AI runs, in `scratch`, an empty folder of the test's own: Kinemate's home, the stand-in's sessions, and a
 * workspace "Line A" whose module Infeed this window builds, with a part list of two parts. `root` is
 * the workspace's folder and `workspace` its id. `vi.unstubAllEnvs()` puts the home back.
 */
export async function makeLine(scratch: string): Promise<{ root: string; workspace: string; held: HeldLock }> {
  vi.stubEnv("KINEMATE_HOME", path.join(scratch, "home"));
  vi.stubEnv("FAKE_CLAUDE_SESSIONS", await fakeSessions(scratch));
  const made = await createWorkspace(scratch, "Line A");
  await addModule(made.path, "Infeed");
  const held = await takeLock(made.path, "infeed");
  const { revision } = await importStep(held, { name: "unit.stp", body: Readable.from([Buffer.from("ISO-10303-21;\r\nEND-ISO-10303-21;\r\n")]) });
  await writeTwoPartMachine(modulePaths(made.path, "infeed").revisionCache(revision.id));
  return { root: made.path, workspace: made.id, held };
}

/** After a test of AI runs: stops them, puts the home back and deletes `scratch`. */
export async function endLine(scratch: string, runs?: Runs): Promise<void> {
  await runs?.stopAll();
  vi.unstubAllEnvs();
  // Windows may hold a chat's folder a moment after the program that worked in it ended, as delete.ts knows.
  await rm(scratch, { recursive: true, force: true, maxRetries: 5 });
}

/** The same line, with a module Lift on rev01 whose table slides 100 mm. rev02 waits: it draws the table 40 mm up, which asks `place:lift`. `held` is the lock of Lift, and `infeed` the other's. */
export async function makeUpdate(scratch: string): Promise<{ root: string; workspace: string; held: HeldLock; infeed: HeldLock }> {
  const { root, workspace, held: infeed } = await makeLine(scratch);
  await addModule(root, "Lift");
  const held = await takeLock(root, "lift");
  for (const up of [0, 40]) {
    const { revision } = await importStep(held, { name: "lift.stp", body: Readable.from([Buffer.from(`ISO-10303-21;\n/* ${up} */\nEND-ISO-10303-21;\n`)]) }, undefined, { waits: true });
    const machine = listOf([
      { path: "Unit/Base:1", shape: block([400, 20, 300]), at: [0, 0, 0] },
      { path: "Unit/Post:1", shape: block([30, 600, 40]), at: [0, 310, 100] },
      { path: "Unit/Table:1", shape: block([200, 10, 150]), at: [0, 100 + up, 0] },
    ]);
    const made = { format: 1, sha256: revision.sha256, recipe: CACHE_RECIPE } as const;
    await publishCache(held, revision.id, "tree", { ...made, scannedAt: new Date().toISOString(), nodes: [] });
    await publishCache(held, revision.id, "parts", { ...machine, ...made, units: "mm", skipped: [] });
  }
  const lift = { id: "lift", name: "Lift", kind: "slide", parts: ["Unit/Table:1"], axis: [0, 1, 0], travel: 100, modelledAt: 0, evidence: "Drawn so.", sure: "high" };
  const motion = MotionFile.parse({ format: 1, belts: [], groups: [lift], stations: [], steps: [] });
  await updateRevision(held, "rev01", (machine) => ({ ...machine, motion }));
  return { root, workspace, held, infeed };
}
