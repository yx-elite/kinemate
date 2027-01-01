import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergeProposal, Proposal } from "@kinemate/schema";

// For tests of runs, here and in the helper (`@kinemate/ai/testing`): the stand-in Claude Code, the
// Python that runs the real tool box, and a machine small enough to write out by hand. The test kit
// for adapters is beside it: transcripts (`transcript.ts`), fake programs (`fake-program.ts`) and
// the contract every adapter passes (`contract.ts`).

export { type FakeAnswer, type FakeCall, type FakeMismatch, type FakeProgram, writeFakeProgram } from "./fake-program.ts";
export { matchFrame, readTranscript, Replayer, type Transcript, TranscriptMismatch } from "./transcript.ts";

/** The stand-in Claude Code. With FAKE_CLAUDE_SCRIPT set, it plays a run against the real tool box. */
export const FAKE_CLAUDE = fileURLToPath(new URL("../../test/fake-claude.mjs", import.meta.url));
/** A folder in `scratch` where the stand-in keeps its sessions (FAKE_CLAUDE_SESSIONS), never in your own Claude Code folder. */
export async function fakeSessions(scratch: string): Promise<string> {
  const folder = path.join(scratch, "sessions");
  await mkdir(folder, { recursive: true });
  return folder;
}
export const REPO = fileURLToPath(new URL("../../../..", import.meta.url));
/** The worker's Python, which also runs the tool box, as in the app. */
export const PYTHON = path.join(REPO, ".venv", ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));

/** True once process `pid` is gone. */
export function gone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
}

/** A machine of two parts: a rod on the centre line of its body. */
export const ROD = "Unit/Rod:1";

/** The tree.json and parts.json of the two-part machine, as far as the tool box reads them. */
export function twoPartMachine() {
  const node = (name: string, kind: string, parent: string | null) => ({ path: parent ? `${parent}/${name}` : name, name, parent, design: `#${name}`, kind });
  const shape = (name: string, radius: number, length: number) => ({
    name,
    volume: Math.PI * radius ** 2 * length,
    area: 1,
    moments: [1, 2, 2],
    box: [[-radius, 0, -radius], [radius, length, radius]],
    fastener: null,
  });
  const at = (y: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0, 1];
  return {
    tree: { nodes: [node("Unit", "assembly", null), node("Rod:1", "part", "Unit"), node("Body:1", "part", "Unit")] },
    parts: {
      shapes: { rod: shape("Rod", 8, 80), body: shape("Body", 22, 100) },
      parts: [
        { path: ROD, shape: "rod", transform: at(50), box: [[-8, 50, -8], [8, 130, 8]], center: [0, 90, 0] },
        { path: "Unit/Body:1", shape: "body", transform: at(0), box: [[-22, 0, -22], [22, 100, 22]], center: [0, 50, 0] },
      ],
      skipped: [],
    },
  };
}

/** Writes the two-part machine's tree.json and parts.json where `cache` says, such as a revision's cache, as the worker would. */
export async function writeTwoPartMachine(cache: { folder: string; tree: string; parts: string }): Promise<void> {
  const { tree, parts } = twoPartMachine();
  await mkdir(cache.folder, { recursive: true });
  await writeFile(cache.tree, JSON.stringify(tree));
  await writeFile(cache.parts, JSON.stringify(parts));
}

/** A right proposal for the two-part machine: the rod is a stopper that rises 25 mm. */
export const TWO_PART_PROPOSAL = {
  belts: [],
  groups: [{ id: "stop1", name: "Stopper", kind: "slide", parts: [ROD], axis: [0, 1, 0], travel: 25, modelledAt: 0, evidence: "A rod in its body", sure: "high" }],
  stations: [],
  cycle: [{ id: "s1", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.3, why: "Stops the pallet" }],
};

/** The mark of every run folder the tests write: the code a message of the engineer's comes with (`ToolboxRequest`). */
export const RUN_MARK = "0a1b2c3d4e5f";

/**
 * Writes a run folder into `folder`: the tool box's request.json and the two-part machine. With
 * `motion`, the module saved the motion of its one proposal, so the step tools change the engineer's
 * motion. Gives the folder.
 */
export async function writeRunFolder(folder: string, motion = false): Promise<string> {
  const { tree, parts } = twoPartMachine();
  await writeFile(path.join(folder, "tree.json"), JSON.stringify(tree));
  await writeFile(path.join(folder, "parts.json"), JSON.stringify(parts));
  const module = motion && { motion: path.join(folder, "motion.json"), proposals: path.join(folder, "proposals") };
  if (module) {
    await mkdir(path.join(module.proposals, "p001"), { recursive: true });
    await writeFile(path.join(module.proposals, "p001", "proposal.json"), JSON.stringify({ proposal: TWO_PART_PROPOSAL }));
    await writeFile(module.motion, JSON.stringify(mergeProposal(null, "p001", Proposal.parse(TWO_PART_PROPOSAL))));
  }
  const request = {
    ...module,
    format: 1,
    tree: path.join(folder, "tree.json"),
    parts: path.join(folder, "parts.json"),
    up: "y",
    questions: path.join(folder, "questions"),
    proposal: path.join(folder, "proposal.json"),
    beat: path.join(folder, "beat"),
    answerWithin: 1800,
    mark: RUN_MARK,
  };
  await writeFile(path.join(folder, "request.json"), JSON.stringify(request));
  return folder;
}
