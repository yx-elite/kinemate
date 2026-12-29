import { updateModule } from "@kinemate/geometry";
import { UpdateAnswers } from "@kinemate/schema";
import { listModules } from "@kinemate/workspace";
import { helperAsks } from "@/server/ai-asks";
import { AiRunBusyError, helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, type ModuleParams, revisionOf } from "@/server/module-ref";

/**
 * Puts the module on this revision with its work carried over by these answers, for the window that
 * builds. The work from before is a saved version first, which it answers with. Not while Kinora
 * works on this module: its changes would be about the machine from before.
 */
export const POST = builderChangeRoute({ answers: UpdateAnswers }, (module, window, { answers }, params: ModuleParams & { revision: string }) =>
  // In the module's queue, where a run of Kinora's starts too, so none can start in between.
  helperBuilders().asBuilder(module, window, async (held) => {
    const { run } = await helperRuns().news(module);
    if (run && !run.ended) {
      const { modules } = await listModules(module.root);
      throw new AiRunBusyError(modules.find(({ id }) => id === module.moduleId)?.name ?? module.moduleId);
    }
    const saved = await updateModule(held, revisionOf(params), answers);
    // What Kinora said was about the update that is done now.
    helperAsks().forget(module);
    return saved;
  }),
);
