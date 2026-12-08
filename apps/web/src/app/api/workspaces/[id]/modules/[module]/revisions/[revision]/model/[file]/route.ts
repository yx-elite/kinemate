import { MODEL_FILES, type ModelFileName, ModelNotReadyError, openModelFile } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, revisionOf } from "@/server/module-ref";

/** One of the revision's 3D files, model.glb or model-far.glb, for the 3D view. Anyone can look. */
export const GET = defineRoute({
  handler: async (_, params: ModuleParams & { revision: string; file: string }) => {
    const { root, moduleId } = await moduleOf(params);
    if (!MODEL_FILES.includes(params.file as ModelFileName)) throw new ModelNotReadyError();
    const found = await openModelFile(root, moduleId, revisionOf(params), params.file as ModelFileName);
    if (!found) throw new ModelNotReadyError();
    // Every processing writes a new model folder, so the browser asks again each time.
    return new Response(found.stream, { headers: { "Content-Type": "model/gltf-binary", "Content-Length": String(found.bytes), "Cache-Control": "no-cache" } });
  },
});
