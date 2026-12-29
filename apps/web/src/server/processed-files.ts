import type { Revision } from "@kinemate/schema";
import { listRevisions, readCache } from "@kinemate/workspace";

/** The STEP files of a module whose 3D model is made, newest first, each with when that was. */
export async function processedFiles(root: string, moduleId: string): Promise<(Revision & { madeAt: string })[]> {
  const revisions = await listRevisions(root, moduleId);
  const models = await Promise.all(revisions.map(({ id }) => readCache(root, moduleId, id, "model")));
  return revisions.flatMap((revision, at) => (models[at] ? [{ ...revision, madeAt: models[at].madeAt }] : []));
}
