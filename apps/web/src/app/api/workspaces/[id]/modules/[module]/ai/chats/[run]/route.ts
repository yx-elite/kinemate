import { readChat } from "@kinemate/workspace";
import { helperRuns } from "@/server/ai-runs";
import { defineRoute } from "@/server/define-route";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, type ModuleParams, moduleOf } from "@/server/module-ref";

type Params = ModuleParams & { run: string };

/** One past chat on this computer, with every event its run had. */
export const GET = defineRoute({ handler: (_, { id, module, run }: Params) => readChat(id, module, run) });

/**
 * Opens a past chat again as the module's chat, for the window that builds: the chat shows, and the
 * next message goes on in it. Refused while a turn goes on in the module's chat.
 */
export const POST = builderChangeRoute({}, (module, window, _, params: Params) => helperBuilders().asBuilder(module, window, (held) => helperRuns().openChat(held, params.run)));

/**
 * Deletes one chat on this computer, once its run has ended, with the Claude Code session it kept.
 * The proposal it handed in stays: it belongs to the module, for everyone.
 */
export const DELETE = defineRoute({
  handler: async (_, params: Params) => helperRuns().deleteChat(await moduleOf(params), params.id, params.run),
});
