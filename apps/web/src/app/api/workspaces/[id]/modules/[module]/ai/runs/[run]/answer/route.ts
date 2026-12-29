import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, WindowId } from "@/server/module-ref";

/**
 * Answers the run, for the window that builds: a question, by its `id`, with the engineer's words,
 * or null to tell Claude to go with its best evidence; a tool it asked to use, with `allow`; or a
 * change to the motion it waits on, with `accept`. `skip` plays a recorded run to its end at once.
 */
export const POST = defineRoute({
  input: z.object({ window: WindowId, id: z.string().min(1), answer: z.string().max(2000).nullable().optional(), allow: z.boolean().optional(), accept: z.boolean().optional(), skip: z.literal(true).optional() }),
  handler: async ({ window, id, answer, allow, accept, skip }, params: ModuleParams & { run: string }) => {
    const runs = helperRuns();
    const found = await moduleOf(params);
    return helperBuilders().asBuilderEvenAway(found, window, () =>
      skip ? runs.skip(found, params.run) : accept !== undefined ? runs.decide(found, params.run, id, accept) : allow === undefined ? runs.answer(found, params.run, id, answer ?? null) : runs.permit(found, params.run, id, allow),
    );
  },
});
