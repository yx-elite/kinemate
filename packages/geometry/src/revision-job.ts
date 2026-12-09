import { rm } from "node:fs/promises";
import path from "node:path";
import { isFile } from "@kinemate/programs";
import { CACHE_RECIPE, type JobKind, ModelFile, PartsFile, type Step, TreeFile, type Warning, type WorkerRequest } from "@kinemate/schema";
import {
  currentPerson,
  type HeldLock,
  localPaths,
  localStep,
  makeJobFolder,
  makeLocalJobFolder,
  modulePaths,
  publishCache,
  publishModel,
  readJson,
  readRevision,
  removeUnfinishedSaves,
  RevisionNotFoundError,
  startJobBeat,
  writeJsonSafely,
} from "@kinemate/workspace";
import { findPacker, type WorkerProgram } from "./find-worker.ts";
import { gigabytes, planProcessing } from "./memory.ts";
import { Packed, PACKED_FILE } from "./pack/packed.ts";
import { type JobEnd, type ProgressMessage, runJob } from "./run-job.ts";

type Options = { signal?: AbortSignal; onMessage?: (message: ProgressMessage) => void };
type Run = (request: WorkerRequest, program?: () => Promise<WorkerProgram>) => Promise<JobEnd>;

/**
 * Runs job `kind` on revision `revisionId` and saves its result in the revision's cache, for the
 * builder: "scan" saves the parts tree, and "process" the part list and the 3D files. The worker
 * reads this computer's own copy of the STEP, so it never waits on a network drive. A file this
 * computer didn't import is copied in first, and checked against the revision (`localStep`).
 * "process" opens the fast reopen copy instead, when this computer has one. The job runs in a
 * folder on this computer's own disk, and only the checked results reach the workspace. While the
 * job runs, its job.json in the revision's cache beats, so teammates see it. Both folders are
 * deleted when the job ends.
 *
 * A file too big for this computer's memory fails at once, before the worker starts. Fails with
 * `StepChangedError` when the workspace's copy isn't the file that was imported, and with
 * `LockLostError` when someone took over before the result was saved.
 */
export async function runRevisionJob(held: HeldLock, revisionId: string, kind: JobKind, options: Options = {}): Promise<JobEnd> {
  const revision = await readRevision(held.root, held.moduleId, revisionId);
  if (!revision) throw new RevisionNotFoundError();
  if (kind === "process") {
    const plan = planProcessing(revision.bytes);
    // Piece by piece comes in a later part. Until then a file this big isn't read at all, so it never fills the memory.
    if (plan.mode === "pieces") return { state: "failed", code: "TOO_BIG", message: `This file needs about ${gigabytes(plan.needs)} of memory and this computer has ${gigabytes(plan.has)}.`, log: [] };
  }
  const local = localPaths(revision.sha256);
  const folder = await makeLocalJobFolder();
  try {
    const shared = await makeJobFolder(held, revisionId);
    const beat = startJobBeat(held, shared, kind);
    const clock = stepClock();
    const run: Run = (request, program) =>
      runJob(request, {
        folder,
        signal: options.signal,
        program,
        onMessage: (message) => {
          if (message.type === "step") {
            beat.step(message.step);
            clock.step(message.step);
          }
          options.onMessage?.(message);
        },
      });
    try {
      let step: string;
      try {
        step = await localStep(modulePaths(held.root, held.moduleId).revision(revisionId).model, revision.sha256, options.signal);
      } catch (error) {
        if (options.signal?.aborted) return { state: "cancelled" };
        throw error;
      }
      const madeFrom = { format: 1, step, sha256: revision.sha256, recipe: CACHE_RECIPE } as const;
      if (kind === "scan") {
        const end = await run({ ...madeFrom, job: "scan", out: path.join(folder, "tree.json") });
        if (end.state !== "done") return end;
        const tree = await readJson(path.join(folder, "tree.json"), TreeFile);
        if (!tree) return wroteNothing("tree.json");
        await publishCache(held, revisionId, "tree", tree);
        return end;
      }
      return await processRevision(held, revisionId, folder, run, { ...madeFrom, reopen: local.reopen, seconds: clock.seconds });
    } finally {
      await beat.stop();
      await rm(shared, { recursive: true, force: true });
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * The "process" job: the worker reads the STEP and writes the part list and the raw GLB, then the
 * pack program packs the GLB into the 3D files. model.json goes in last, and the part list and the
 * model folder are each published in one step.
 */
async function processRevision(
  held: HeldLock,
  revisionId: string,
  folder: string,
  run: Run,
  { seconds, ...madeFrom }: { format: 1; step: string; sha256: string; recipe: number; reopen: string; seconds: () => Record<string, number> },
): Promise<JobEnd> {
  await removeUnfinishedSaves(madeFrom.sha256);
  const request = { ...madeFrom, job: "process", out: folder } as const;
  const reopens = await isFile(madeFrom.reopen);
  let worker = await run(request);
  // The worker passes over a broken reopen copy, but a copy damaged on disk can still crash
  // OpenCascade. It is only a copy, so it goes, and the worker reads the STEP once more.
  if (reopens && worker.state === "failed" && worker.code === "CRASHED") {
    await rm(madeFrom.reopen, { force: true });
    worker = await run(request);
  }
  if (worker.state !== "done") return worker;
  const parts = await readJson(path.join(folder, "parts.json"), PartsFile);
  if (!parts) return wroteNothing("parts.json");

  const model = path.join(folder, "model");
  const pack = await run({ format: 1, job: "pack", raw: path.join(folder, "raw.glb"), out: model }, findPacker);
  if (pack.state !== "done") return pack;
  const packed = await readJson(path.join(folder, PACKED_FILE), Packed);
  if (!packed) return wroteNothing(PACKED_FILE, "The pack program");

  const file: ModelFile = {
    format: 1,
    sha256: madeFrom.sha256,
    recipe: madeFrom.recipe,
    madeAt: new Date().toISOString(),
    madeBy: currentPerson(),
    mode: "whole",
    files: packed.files,
    counts: { parts: packed.parts, shapes: Object.keys(parts.shapes).length, triangles: packed.triangles, farTriangles: packed.farTriangles },
    seconds: seconds(),
    peakMemory: Math.max(worker.peakMemory, pack.peakMemory),
    warnings: skippedWarning(parts.skipped),
  };
  await writeJsonSafely(path.join(model, "model.json"), ModelFile, file);
  await publishCache(held, revisionId, "parts", parts);
  await publishModel(held, revisionId, model);
  return { state: "done", peakMemory: file.peakMemory };
}

/** How long each step took, in seconds: a step lasts until the next one starts. */
function stepClock() {
  const seconds: Record<string, number> = {};
  let current: { step: Step; at: number } | undefined;
  const lap = () => {
    if (current) seconds[current.step] = (seconds[current.step] ?? 0) + (performance.now() - current.at) / 1000;
  };
  return {
    step(step: Step) {
      lap();
      current = { step, at: performance.now() };
    },
    seconds() {
      lap();
      current = current && { ...current, at: performance.now() };
      return { ...seconds };
    },
  };
}

/** Parts with no solid shape are left out of the 3D files. People see why. */
function skippedWarning(skipped: PartsFile["skipped"]): Warning[] {
  if (!skipped.length) return [];
  const parts = skipped.length === 1 ? "1 part has" : `${skipped.length} parts have`;
  return [{ code: "NO_SOLID", message: `${parts} no solid shape and ${skipped.length === 1 ? "is" : "are"} left out.`, paths: skipped.map((part) => part.path) }];
}

/** `program`, the worker or the pack program, said it was done, but its result `file` is missing or doesn't fit its shape. */
function wroteNothing(file: string, program = "The worker"): JobEnd {
  return { state: "failed", code: "CRASHED", message: `${program} said it was done, but wrote no ${file}.`, log: [] };
}
