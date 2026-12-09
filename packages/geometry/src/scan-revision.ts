import { rm } from "node:fs/promises";
import path from "node:path";
import { isFile } from "@kinemate/programs";
import { CACHE_RECIPE, TreeFile } from "@kinemate/schema";
import { assertStillMine, type HeldLock, localPaths, makeLocalJobFolder, modulePaths, publishCache, readJson, readRevision, RevisionNotFoundError } from "@kinemate/workspace";
import { type JobEnd, type ProgressMessage, runJob } from "./run-job.ts";

/**
 * Makes the parts tree of revision `revisionId` and saves it as its tree.json, for the builder. The
 * worker reads this computer's local copy of the STEP when there is one, so the scan never waits on
 * a network drive, and the workspace's copy otherwise. The job runs in a folder on this computer's
 * own disk, deleted when the job ends, and only the checked tree reaches the workspace. Fails with
 * `LockLostError` when someone took over before the tree was saved.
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

  await assertStillMine(held);
  const folder = await makeLocalJobFolder();
  try {
    const out = path.join(folder, "tree.json");
    const end = await runJob({ format: 1, job: "scan", step, out, sha256: revision.sha256, recipe: CACHE_RECIPE }, { folder, ...options });
    if (end.state !== "done") return end;
    const tree = await readJson(out, TreeFile);
    if (!tree) return { state: "failed", code: "CRASHED", message: "The worker said it was done, but wrote no parts tree.", log: [] };
    await publishCache(held, revisionId, "tree", tree);
    return end;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
