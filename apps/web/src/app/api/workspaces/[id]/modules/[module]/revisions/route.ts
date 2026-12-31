import { guessUp, placedBy, type RevisionRow } from "@kinemate/schema";
import { currentRevision, listRevisions, NOTHING_CHOSEN, readCache, readPartCounts, readPlacement, unlessNewer } from "@kinemate/workspace";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { fileIn } from "@/server/file-in";
import { type ModuleParams as Params, moduleListRoute, moduleOf, WindowId } from "@/server/module-ref";

/** The module's imported STEP files, newest first, each with whether the module is on it, and its part list's counts, the machine's size and the 3D model's facts once they are made. */
export const GET = moduleListRoute(async (root, moduleId): Promise<RevisionRow[]> => {
  const [revisions, current, placement] = await Promise.all([listRevisions(root, moduleId), currentRevision(root, moduleId), unlessNewer(readPlacement(root, moduleId), NOTHING_CHOSEN)]);
  return Promise.all(
    revisions.map(async (revision) => {
      const [parts, model] = await Promise.all([readPartCounts(root, moduleId, revision.id), readCache(root, moduleId, revision.id, "model")]);
      return {
        ...revision,
        current: revision.id === current,
        placement: placedBy(placement, guessUp(revision.program)),
        parts,
        model: model && { shapes: model.counts.shapes, madeAt: model.madeAt, madeBy: model.madeBy },
      };
    }),
  );
});

/**
 * Imports the STEP file in the body as the next revision, for the window that builds. The body is
 * the file itself, streamed to disk. Closing the request cancels the import.
 */
export const POST = defineRoute({
  input: z.object({ window: WindowId, name: z.string().trim().min(1).max(255) }),
  fileBody: true,
  handler: async ({ window, name }, params: Params, request) =>
    helperBuilders().importStep(await moduleOf(params), window, { name, body: fileIn(request) }, request.signal),
});
