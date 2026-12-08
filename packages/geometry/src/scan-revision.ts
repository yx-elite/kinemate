import { stat } from "node:fs/promises";
import path from "node:path";
import { CACHE_RECIPE, TreeFile } from "@kinemate/schema";
import { type HeldLock, localPaths, makeJobFolder, modulePaths, publishCache, readJson, readRevision, removeJobFolder, RevisionNotFoundError } from "@kinemate/workspace";
import { type JobEnd, type ProgressMessage, runJob } from "./run-job.ts";

/**
 * Makes the parts tree of revision `revisionId` and saves it as its tree.json, for the builder. The
 * worker reads this computer's local copy of the STEP when there is one, so the scan never waits on
 * a network drive, and the workspace's copy otherwise. The job folder is deleted when the job ends.
 * Fails with `LockLostError` when someone took over before the tree was saved.
 */
export async function scanRevision(
  held: HeldLock,
  revisionId: string,
  options: { signal?: AbortSignal; onMessage?: (message: ProgressMessage) => void } = {},
): Promise<JobEnd> {
  const revision = await readRevision(held.root, held.moduleId, revisionId);
  if (!revision) throw new RevisionNotFoundError();
  const local = localPaths(revision.sha256).step;
  const step = (await isFile(local)) ? local : modulePaths(held.root, held.moduleId).revision(revisionId).model;

  const folder = await makeJobFolder(held, revisionId);
  try {
    const out = path.join(folder, "tree.json");
    const end = await runJob({ format: 1, job: "scan", step, out, sha256: revision.sha256, recipe: CACHE_RECIPE }, { folder, ...options });
    if (end.state !== "done") return end;
    const tree = await readJson(out, TreeFile);
    if (!tree) return { state: "failed", code: "CRASHED", message: "The worker said it was done, but wrote no parts tree.", log: [] };
    await publishCache(held, revisionId, "tree", tree);
    return end;
  } finally {
    await removeJobFolder(folder);
  }
}

async function isFile(file: string): Promise<boolean> {
  return (await stat(file).catch(() => null))?.isFile() ?? false;
}
