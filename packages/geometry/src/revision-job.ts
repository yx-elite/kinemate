import { rm } from "node:fs/promises";
import path from "node:path";
import { isFile } from "@kinemate/programs";
import { CACHE_RECIPE, type JobKind, PartsFile, TreeFile, type WorkerRequest } from "@kinemate/schema";
import {
  type HeldLock,
  localPaths,
  makeJobFolder,
  makeLocalJobFolder,
  modulePaths,
  publishCache,
  readJson,
  readRevision,
  RevisionNotFoundError,
  startJobBeat,
} from "@kinemate/workspace";
import { gigabytes, planProcessing } from "./memory.ts";
import { type JobEnd, type ProgressMessage, runJob } from "./run-job.ts";

/** What each job asks the worker for, and the cache file it saves from what the worker wrote into the job folder. */
const KINDS = {
  scan: { out: (folder: string) => path.join(folder, "tree.json"), result: (folder: string) => path.join(folder, "tree.json"), cache: "tree", shape: TreeFile },
  process: { out: (folder: string) => folder, result: (folder: string) => path.join(folder, "parts.json"), cache: "parts", shape: PartsFile },
} as const;

/**
 * Runs job `kind` on revision `revisionId` and saves its result in the revision's cache, for the
 * builder: "scan" saves the parts tree, and "process" the part list. The worker reads this
 * computer's local copy of the STEP when there is one, so it never waits on a network drive, and
 * the workspace's copy otherwise. The job runs in a folder on this computer's own disk, and only
 * the checked result reaches the workspace. While the job runs, its job.json in the revision's
 * cache beats, so teammates see it. Both folders are deleted when the job ends.
 *
 * A file too big for this computer's memory fails at once, before the worker starts. Fails with
 * `LockLostError` when someone took over before the result was saved.
 */
export async function runRevisionJob(
  held: HeldLock,
  revisionId: string,
  kind: JobKind,
  { signal, onMessage }: { signal?: AbortSignal; onMessage?: (message: ProgressMessage) => void } = {},
): Promise<JobEnd> {
  const revision = await readRevision(held.root, held.moduleId, revisionId);
  if (!revision) throw new RevisionNotFoundError();
  if (kind === "process") {
    const plan = planProcessing(revision.bytes);
    // Piece by piece comes in a later part. Until then a file this big isn't read at all, so it never fills the memory.
    if (plan.mode === "pieces") return { state: "failed", code: "TOO_BIG", message: `This file needs about ${gigabytes(plan.needs)} of memory and this computer has ${gigabytes(plan.has)}.`, log: [] };
  }
  const local = localPaths(revision.sha256).step;
  const step = (await isFile(local)) ? local : modulePaths(held.root, held.moduleId).revision(revisionId).model;

  const shared = await makeJobFolder(held, revisionId);
  const beat = startJobBeat(held, shared, kind);
  let folder: string | undefined;
  try {
    folder = await makeLocalJobFolder();
    const { out, result: resultFile, cache, shape } = KINDS[kind];
    const request: WorkerRequest = { format: 1, job: kind, step, out: out(folder), sha256: revision.sha256, recipe: CACHE_RECIPE };
    const end = await runJob(request, {
      folder,
      signal,
      onMessage: (message) => {
        if (message.type === "step") beat.step(message.step);
        onMessage?.(message);
      },
    });
    if (end.state !== "done") return end;
    const result = await readJson(resultFile(folder), shape);
    if (!result) return { state: "failed", code: "CRASHED", message: `The worker said it was done, but wrote no ${path.basename(resultFile(folder))}.`, log: [] };
    await publishCache(held, revisionId, cache, result);
    return end;
  } finally {
    await beat.stop();
    await Promise.all([shared, folder].map((each) => each && rm(each, { recursive: true, force: true })));
  }
}
