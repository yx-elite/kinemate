import { ShareRequest } from "@kinemate/schema";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { previewShare } from "@/server/share";

/** What the Share window shows for these choices. It changes nothing, so anyone can look: it is no GET because the parts to leave out can be too many for an address. */
export const POST = defineRoute({ input: ShareRequest, handler: async (asked, params: ModuleParams) => previewShare(await moduleOf(params), asked) });
