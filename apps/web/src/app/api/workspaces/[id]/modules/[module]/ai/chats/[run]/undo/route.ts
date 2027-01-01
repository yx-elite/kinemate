import { CycleId } from "@kinemate/schema";
import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, type ModuleParams } from "@/server/module-ref";

/**
 * Takes back Kinora's changes to the motion and the tour in the module's chat, for the window that builds:
 * the change `change`, or every one when left out (Undo all). Answers with the saved motion of `cycle`, or of the main one. Refused in
 * words when a step or a shot changed since, so the engineer's own edits are never lost.
 */
export const POST = builderChangeRoute({ change: z.string().min(1).max(100).optional(), cycle: CycleId.optional() }, (module, window, { change, cycle }, params: ModuleParams & { run: string }) =>
  helperBuilders().asBuilder(module, window, (held) => helperRuns().undo(held, params.id, params.run, change, cycle)),
);
