import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, WindowId } from "@/server/module-ref";

/**
 * Answers the run, for the window that builds: a question, by its `id`, with the engineer's words,
 * or null to tell Claude to go with its best evidence; or a tool it asked to use, with `allow`.
 */
export const POST = defineRoute({
  input: z.object({ window: WindowId, id: z.string().min(1), answer: z.string().max(2000).nullable().optional(), allow: z.boolean().optional() }),
  handler: async ({ window, id, answer, allow }, params: ModuleParams & { run: string }) => {
    const runs = helperRuns();
    return helperBuilders().asBuilder(await moduleOf(params), window, (held) =>
      allow === undefined ? runs.answer(held, params.run, id, answer ?? null) : runs.permit(held, params.run, id, allow),
    );
  },
});
