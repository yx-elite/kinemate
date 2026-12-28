import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { isFile } from "@kinemate/programs";
import { CACHE_RECIPE, type JobKind, ModelFile, PartsFile, PiecesFile, type Step, TreeFile, type Warning, type WorkerRequest } from "@kinemate/schema";
import { inEnglish, say } from "@kinemate/words";
import {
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
  removeScratch,
  removeUnfinishedSaves,
  RevisionNotFoundError,
  startJobBeat,
  writeJsonSafely,
} from "@kinemate/workspace";
import { findPacker, type WorkerProgram } from "./find-worker.ts";
import { joinPartLists } from "./join-part-lists.ts";
import { type ProcessingPlan, planProcessing } from "./memory.ts";
import { Packed, PACKED_FILE } from "./pack/packed.ts";
import { type JobEnd, type ProgressMessage, runJob } from "./run-job.ts";

type Options = { signal?: AbortSignal; onMessage?: (message: ProgressMessage) => void };
type Run = (request: WorkerRequest, program?: () => Promise<WorkerProgram>) => Promise<JobEnd>;
/** What every job of one revision reads, and what its results must name. */
type MadeFrom = Pick<Extract<WorkerRequest, { job: "scan" }>, "format" | "step" | "sha256" | "recipe">;
/** The part list and the raw GLBs the worker made, before the pack program packs them. `checked` is true only when `parts` came straight from `PartsFile` parsing without further joining. */
type Read = { state: "read"; parts: PartsFile; checked: boolean; raws: string[]; peakMemory: number };
type Failed = Exclude<JobEnd, { state: "done" }>;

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
 * A file too big for this computer's memory is read piece by piece (see `readInPieces`). "process"
 * first tells `onMessage` which it does, and why, in a `plan` message. Fails with
 * `StepChangedError` when the workspace's copy isn't the file that was imported, and with
 * `LockLostError` when someone took over before the result was saved.
 */
export async function runRevisionJob(held: HeldLock, revisionId: string, kind: JobKind, options: Options = {}): Promise<JobEnd> {
  const revision = await readRevision(held.root, held.moduleId, revisionId);
  if (!revision) throw new RevisionNotFoundError();
  const plan = planProcessing(revision.bytes);
  if (kind === "process") options.onMessage?.({ type: "plan", ...plan });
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
      const madeFrom: MadeFrom = { format: 1, step, sha256: revision.sha256, recipe: CACHE_RECIPE };
      if (kind === "scan") {
        const end = await run({ ...madeFrom, job: "scan", out: path.join(folder, "tree.json") });
        if (end.state !== "done") return end;
        const tree = await readJson(path.join(folder, "tree.json"), TreeFile);
        if (!tree) return wroteNothing("tree.json");
        await publishCache(held, revisionId, "tree", tree, { checked: true });
        return end;
      }
      await removeUnfinishedSaves(revision.sha256);
      const read = plan.mode === "whole" ? await readWhole(folder, run, madeFrom) : await readInPieces(folder, run, madeFrom, plan, options.onMessage);
      return await processRevision(held, revisionId, folder, run, plan, clock.seconds, read);
    } finally {
      await beat.stop();
      await removeScratch(shared);
    }
  } finally {
    await removeScratch(folder);
  }
}

/** The whole file in one go: the worker reads the STEP, or its fast reopen copy. */
async function readWhole(folder: string, run: Run, madeFrom: MadeFrom): Promise<Read | Failed> {
  const end = await processWithCopy(run, { ...madeFrom, job: "process", out: folder, reopen: localPaths(madeFrom.sha256).reopen });
  if (end.state !== "done") return end;
  const parts = await readJson(path.join(folder, "parts.json"), PartsFile);
  if (!parts) return wroteNothing("parts.json");
  return { state: "read", parts, checked: true, raws: [path.join(folder, "raw.glb")], peakMemory: end.peakMemory };
}

/**
 * Piece by piece, for a file too big for this computer's memory: the worker cuts it into pieces
 * that each fit, then reads them one after another, each with a fast reopen copy of its own. Their
 * part lists are joined here, in the order of the parts tree the cut job wrote, and their raw GLBs
 * by the pack program. A piece with no solid part only adds to the parts left out. `onMessage`
 * hears which piece runs.
 */
async function readInPieces(folder: string, run: Run, madeFrom: MadeFrom, plan: ProcessingPlan, onMessage: Options["onMessage"]): Promise<Read | Failed> {
  const local = localPaths(madeFrom.sha256);
  const list = path.join(folder, "pieces.json");
  const cut = await run({ ...madeFrom, job: "cut", out: list, pieces: local.pieces, most: plan.most });
  if (cut.state !== "done") return cut;
  const piecesFile = await readJson(list, PiecesFile);
  if (!piecesFile) return wroteNothing("pieces.json");
  const { pieces, nodes } = piecesFile;

  const parts: PartsFile[] = [];
  const raws: string[] = [];
  let peakMemory = cut.peakMemory;
  for (const [number, piece] of pieces.entries()) {
    onMessage?.({ type: "piece", done: number, total: pieces.length, bytes: piece.bytes });
    const out = path.join(folder, "pieces", String(number));
    await mkdir(out, { recursive: true });
    const reopen = local.pieceReopen(piece.key);
    const end = await processWithCopy(run, { ...madeFrom, job: "process", step: piece.step, out, reopen, parts: piece.parts });
    if (end.state !== "done") return end;
    const found = await readJson(path.join(out, "parts.json"), PartsFile);
    if (!found) return wroteNothing("parts.json");
    parts.push(found);
    // A piece with no solid part, such as a sub-assembly of surfaces, draws nothing: the worker wrote no raw GLB.
    if (found.parts.length > 0) raws.push(path.join(out, "raw.glb"));
    peakMemory = Math.max(peakMemory, end.peakMemory);
  }
  // Only here is it known that no piece has one. A whole read fails the same way, in the worker.
  if (raws.length === 0) return { state: "failed", code: "NO_SOLIDS", said: say("jobs.noSolids"), log: [] };
  return { state: "read", parts: joinPartLists(parts, nodes), checked: false, raws, peakMemory };
}

/**
 * Runs the worker's "process" job. The worker passes over a broken reopen copy, but a copy damaged
 * on disk can still crash OpenCascade. It is only a copy, so after such a crash it goes, and the
 * worker reads the STEP once more.
 */
async function processWithCopy(run: Run, request: Extract<WorkerRequest, { job: "process" }>): Promise<JobEnd> {
  const reopens = await isFile(request.reopen);
  const end = await run(request);
  if (!reopens || end.state !== "failed" || end.code !== "CRASHED") return end;
  await rm(request.reopen, { force: true });
  return run(request);
}

/**
 * The end of "process": the pack program packs the raw GLBs into the 3D files. model.json goes in
 * last, and the part list and the model folder are each published in one step.
 */
async function processRevision(held: HeldLock, revisionId: string, folder: string, run: Run, plan: ProcessingPlan, seconds: () => Record<string, number>, read: Read | Failed): Promise<JobEnd> {
  if (read.state !== "read") return read;
  const model = path.join(folder, "model");
  const pack = await run({ format: 1, job: "pack", raws: read.raws, out: model }, findPacker);
  if (pack.state !== "done") return pack;
  const packed = await readJson(path.join(folder, PACKED_FILE), Packed);
  if (!packed) return wroteNothing(PACKED_FILE, say("jobs.packerWroteNothing", { file: PACKED_FILE }));

  const { parts } = read;
  const file: ModelFile = {
    format: 1,
    sha256: parts.sha256,
    recipe: parts.recipe,
    madeAt: new Date().toISOString(),
    madeBy: held.lock.builder,
    mode: plan.mode,
    files: packed.files,
    counts: { parts: packed.parts, shapes: Object.keys(parts.shapes).length, triangles: packed.triangles, farTriangles: packed.farTriangles },
    seconds: seconds(),
    peakMemory: Math.max(read.peakMemory, pack.peakMemory),
    warnings: skippedWarning(parts.skipped),
  };
  await writeJsonSafely(path.join(model, "model.json"), ModelFile, file);
  await publishCache(held, revisionId, "parts", parts, { checked: read.checked });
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

/** Parts with no solid shape are left out of the 3D files. A teammate may read this file, so its words are English. */
function skippedWarning(skipped: PartsFile["skipped"]): Warning[] {
  if (!skipped.length) return [];
  return [{ code: "NO_SOLID", message: inEnglish(say("jobs.leftOut", { count: skipped.length })), paths: skipped.map((part) => part.path) }];
}

/** `program`, the worker or the pack program, said it was done, but its result `file` is missing or doesn't fit its shape. */
function wroteNothing(file: string, said = say("jobs.workerWroteNothing", { file })): Failed {
  return { state: "failed", code: "CRASHED", said, log: [] };
}
