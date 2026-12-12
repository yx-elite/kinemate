import { DEFAULT_RUN_CHOICE, RunEffort, RunModel } from "@kinemate/schema";
import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute } from "@/server/module-ref";

/**
 * Starts finding what moves in the module, with the engineer's hint, the model and effort they
 * chose and whether every tool use asks first, for the window that builds. One run at a time on this computer.
 */
export const POST = builderChangeRoute(
  { hint: z.string().max(2000), model: RunModel.default(DEFAULT_RUN_CHOICE.model), effort: RunEffort.default(DEFAULT_RUN_CHOICE.effort), ask: z.boolean().default(DEFAULT_RUN_CHOICE.ask) },
  (module, window, { hint, ...choice }) => helperBuilders().asBuilder(module, window, (held) => helperRuns().start(held, hint, choice)),
);
