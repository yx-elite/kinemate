import { Readable } from "node:stream";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { previewPage } from "@/server/share";
import { ShareQuestion } from "@/server/share-question";

/** The page your customer would open, for the preview in the Share window. */
export const GET = defineRoute({
  input: ShareQuestion,
  handler: async ({ ask }, params: ModuleParams, request) => {
    const page = Readable.from(await previewPage(await moduleOf(params), ask, request.signal), { objectMode: false });
    return new Response(Readable.toWeb(page) as ReadableStream<Uint8Array>, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  },
});
