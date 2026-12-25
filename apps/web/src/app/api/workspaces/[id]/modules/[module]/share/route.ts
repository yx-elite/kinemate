import { ShareName, ShareRequest } from "@kinemate/schema";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { saveShare } from "@/server/share";

/** Saves the module as one file in the workspace's exports folder. Also for someone who only views: it changes nothing in the module. */
export const POST = defineRoute({ input: ShareRequest.extend({ name: ShareName }), handler: async ({ name, ...asked }, params: ModuleParams, request) => saveShare(await moduleOf(params), asked, name, request.signal) });
