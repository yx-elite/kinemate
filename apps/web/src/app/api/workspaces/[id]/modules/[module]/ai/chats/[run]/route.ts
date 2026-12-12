import { deleteChat, readChat } from "@kinemate/workspace";
import { helperRuns } from "@/server/ai-runs";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";

type Params = ModuleParams & { run: string };

/** One past chat on this computer, with every event its run had. */
export const GET = defineRoute({ handler: (_, { id, module, run }: Params) => readChat(id, module, run) });

/**
 * Deletes one chat on this computer, once its run has ended. The proposal it handed in stays: it
 * belongs to the module, for everyone.
 */
export const DELETE = defineRoute({
  handler: async (_, params: Params) => {
    await helperRuns().forget(await moduleOf(params), params.run);
    await deleteChat(params.id, params.module, params.run);
  },
});
