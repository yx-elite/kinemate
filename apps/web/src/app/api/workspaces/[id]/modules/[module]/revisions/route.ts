import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { listRevisions } from "@kinemate/workspace";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams as Params, moduleOf, WindowId } from "@/server/module-ref";

/** The module's imported STEP files, newest first. Anyone can look. */
export const GET = defineRoute({
  handler: async (_, params: Params) => {
    const { root, moduleId } = await moduleOf(params);
    return listRevisions(root, moduleId);
  },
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
