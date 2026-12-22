import { ShareName, ShareRequest } from "@kinemate/schema";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { previewShare, saveShare } from "@/server/share";
import { ShareQuestion } from "@/server/share-question";

/** What the Share window shows for these choices. Anyone can look. */
export const GET = defineRoute({ input: ShareQuestion, handler: async ({ ask }, params: ModuleParams) => previewShare(await moduleOf(params), ask) });

/** Saves the module as one file in the workspace's exports folder. Also for someone who only views: it changes nothing in the module. */
export const POST = defineRoute({ input: ShareRequest.extend({ name: ShareName }), handler: async ({ name, ...asked }, params: ModuleParams, request) => saveShare(await moduleOf(params), asked, name, request.signal) });
