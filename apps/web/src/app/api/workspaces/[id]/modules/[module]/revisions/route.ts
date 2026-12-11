import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { guessUp, placedBy, type RevisionRow } from "@kinemate/schema";
import { listRevisions, readCache, readPartCounts, readPlacement } from "@kinemate/workspace";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams as Params, moduleListRoute, moduleOf, WindowId } from "@/server/module-ref";

/** The module's imported STEP files, newest first, each with its part list's counts, the machine's size and the 3D files' facts once they are made. */
export const GET = moduleListRoute(async (root, moduleId): Promise<RevisionRow[]> => {
  const [revisions, placement] = await Promise.all([listRevisions(root, moduleId), readPlacement(root, moduleId)]);
  return Promise.all(
    revisions.map(async (revision) => {
      const [parts, model] = await Promise.all([readPartCounts(root, moduleId, revision.id), readCache(root, moduleId, revision.id, "model")]);
      return {
        ...revision,
        placement: placedBy(placement, guessUp(revision.program)),
        parts,
        model: model && {
          bytes: model.files.model,
          farBytes: model.files.far,
          triangles: model.counts.triangles,
          farTriangles: model.counts.farTriangles,
          madeAt: model.madeAt,
          madeBy: model.madeBy,
        },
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

/** The request body as a Node stream. The browser's and Node's stream types differ only in their type names. */
function fileIn(request: Request): Readable {
  return request.body ? Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>) : Readable.from([]);
}
