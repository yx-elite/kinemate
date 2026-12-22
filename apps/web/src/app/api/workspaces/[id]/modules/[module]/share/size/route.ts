import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { shareSize } from "@/server/share";
import { ShareQuestion } from "@/server/share-question";

/** How many bytes the shared file would be. */
export const GET = defineRoute({ input: ShareQuestion, handler: async ({ ask }, params: ModuleParams, request) => ({ bytes: await shareSize(await moduleOf(params), ask, request.signal) }) });
