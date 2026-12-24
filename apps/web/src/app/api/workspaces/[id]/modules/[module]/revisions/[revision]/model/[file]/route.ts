import { MODEL_FILES, openModelFile } from "@kinemate/workspace";
import { t } from "@kinemate/words";
import { defineRoute, fail } from "@/server/define-route";
import { type ModuleParams, moduleOf, revisionOf } from "@/server/module-ref";

/** One of the revision's 3D files, model.glb or model-far.glb, for the 3D view. Anyone can look. Not found until processing has made it. */
export const GET = defineRoute({
  handler: async (_, params: ModuleParams & { revision: string; file: string }, request) => {
    const { root, moduleId } = await moduleOf(params);
    const name = MODEL_FILES.find((file) => file === params.file);
    const found = name && (await openModelFile(root, moduleId, revisionOf(params), name));
    if (!found) return fail(404, "MODEL_NOT_READY", t("errors.modelFileNotFound"));
    // A page that left before the first byte never reads the stream, and then nothing else closes the file.
    const close = () => void found.stream.cancel().catch(() => {});
    if (request.signal.aborted) close();
    else request.signal.addEventListener("abort", close, { once: true });
    // The page names the file by when its model was made, so that address always means these bytes, and the browser keeps them.
    // Only while the helper is sure the bytes are that model's: else the browser asks again next time.
    const named = found.madeAt !== null && new URL(request.url).searchParams.get("made") === found.madeAt;
    return new Response(found.stream, {
      headers: { "Content-Type": "model/gltf-binary", "Content-Length": String(found.bytes), "Cache-Control": named ? "private, max-age=31536000, immutable" : "no-cache" },
    });
  },
});
