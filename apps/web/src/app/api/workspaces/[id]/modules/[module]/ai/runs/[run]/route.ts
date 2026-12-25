import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderDeleteRoute, type ModuleParams } from "@/server/module-ref";

/** Stops the run at once, for the window that builds. */
export const DELETE = builderDeleteRoute<ModuleParams & { run: string }>((module, window, { run }) =>
  helperBuilders().asBuilderEvenAway(module, window, () => helperRuns().stop(module, run)),
);
