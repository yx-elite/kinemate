import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { RunEvent } from "@kinemate/schema";
import { afterAll, describe, expect, it } from "vitest";
import type { Ending, RunSettings } from "./adapter.ts";
import { type Attempt, type AttemptInput, startRunWith, type Talk } from "./run.ts";
import { writeRunFolder } from "./testing/index.ts";

const scratch: string[] = [];
afterAll(() => Promise.all(scratch.map((folder) => rm(folder, { recursive: true, force: true }))));
async function runFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "km-run-"));
  scratch.push(folder);
  return writeRunFolder(folder);
}

const CAPABILITIES = { permissionPrompts: true, planLimit: false, resume: true, webSearch: false, exactCost: false, paysPerRun: false };

/** A stand-in adapter: each start does what `starts` says, in order. */
function talkOf(starts: ((input: AttemptInput) => Partial<Attempt> & { ending: Promise<Ending> })[]): Talk {
  let next = 0;
  return {
    capabilities: CAPABILITIES,
    workFolder: "work",
    start(input) {
      const start = starts[next++];
      if (!start) throw new Error("No more starts.");
      const made = start(input);
      return { pid: () => undefined, stop: async () => {}, cost: () => ({ tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false }), models: () => new Map(), ...made };
    },
  };
}

function settingsFor(folder: string, more: Partial<RunSettings> = {}) {
  const events: RunEvent[] = [];
  const settings: RunSettings = { python: "python", folder, message: "What moves?", model: "a-model", timeLimitMs: 60_000, onEvent: (event) => events.push(event), ...more };
  return { settings, events };
}

describe("the shared run", () => {
  it("fails the start itself when the program can't start, and leaves no heartbeat behind", async () => {
    const folder = await runFolder();
    const { settings, events } = settingsFor(folder);
    const talk = talkOf([
      () => {
        throw new Error("No API key is saved.");
      },
    ]);
    await expect(startRunWith(talk, settings)).rejects.toThrow("No API key is saved.");
    expect(await readdir(folder)).not.toContain("beat");
    expect(events).toEqual([]);
  });

  it("ends as a failed run when the new session it starts again with can't start", async () => {
    const folder = await runFolder();
    const { settings, events } = settingsFor(folder, { resume: "an-old-session", fresh: "The chat so far." });
    const talk = talkOf([
      () => ({ ending: Promise.resolve({ end: "failed", message: "No such session." }) }),
      () => {
        throw new Error("No API key is saved.");
      },
    ]);
    const run = await startRunWith(talk, settings);
    expect(await run.ended).toMatchObject({ type: "end", end: "failed", message: "No API key is saved." });
    expect(events.filter((event) => event.type === "end")).toHaveLength(1);
  });

  it("ends as a failed run when a start's ending rejects", async () => {
    const { settings } = settingsFor(await runFolder());
    const run = await startRunWith(talkOf([() => ({ ending: Promise.reject(new Error("The pipe broke.")) })]), settings);
    expect(await run.ended).toMatchObject({ end: "failed", message: "The pipe broke." });
  });

  it("keeps the end it was given when the program stops", async () => {
    const { settings } = settingsFor(await runFolder());
    const run = await startRunWith(talkOf([() => ({ ending: new Promise<Ending>(() => {}) })]), settings);
    run.stop();
    expect(await run.ended).toMatchObject({ end: "stopped" });
  });
});
