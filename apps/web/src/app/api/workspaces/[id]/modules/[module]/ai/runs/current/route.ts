import { z } from "zod";
import { helperRuns, RUN_NEWS_WAIT_MS } from "@/server/ai-runs";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";

/**
 * The module's run on this computer and its events after number `after`. With `wait`, an answer
 * with nothing new holds on up to 25 s for news. `ended` and `writing` say how the page shows the run: a change of one of them is news too. `run` is the run the page already follows: for
 * another one, the events come from the first. A reload starts again from event 0, and never stops
 * a run.
 */
export const GET = defineRoute({
  input: z.object({ after: z.coerce.number().int().nonnegative().optional(), run: z.string().optional(), ended: z.stringbool().optional(), writing: z.string().optional(), wait: z.string().optional() }),
  handler: async ({ after, run, ended, writing, wait }, params: ModuleParams) => helperRuns().news(await moduleOf(params), { after, run, ended, writing: writing !== undefined, waitMs: wait === undefined ? 0 : RUN_NEWS_WAIT_MS }),
});
