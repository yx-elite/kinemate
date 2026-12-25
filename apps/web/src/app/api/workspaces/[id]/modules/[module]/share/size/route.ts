import { ShareRequest } from "@kinemate/schema";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { shareSize } from "@/server/share";

/** How many bytes the shared file would be. It keeps nothing: see the preview's route for why it is no GET. */
export const POST = defineRoute({ input: ShareRequest, handler: async (asked, params: ModuleParams, request) => ({ bytes: await shareSize(await moduleOf(params), asked, request.signal) }) });
