import { readChat } from "@kinemate/workspace";
import { helperRuns } from "@/server/ai-runs";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";

type Params = ModuleParams & { run: string };

/** One past chat on this computer, with every event its run had. */
export const GET = defineRoute({ handler: (_, { id, module, run }: Params) => readChat(id, module, run) });

/**
 * Deletes one chat on this computer, once its run has ended, with the Claude Code session it kept.
 * The proposal it handed in stays: it belongs to the module, for everyone.
 */
export const DELETE = defineRoute({
  handler: async (_, params: Params) => helperRuns().deleteChat(await moduleOf(params), params.id, params.run),
});
