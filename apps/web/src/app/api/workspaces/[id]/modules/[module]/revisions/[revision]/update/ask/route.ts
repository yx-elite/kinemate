import { type AskedNews, DEFAULT_RUN_CHOICE, RunEffort, RunModel, UpdateAnswers } from "@kinemate/schema";
import { z } from "zod";
import { helperAsks } from "@/server/ai-asks";
import { RUN_NEWS_WAIT_MS } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { builderChangeRoute, type ModuleParams, moduleOf, revisionOf, WindowId } from "@/server/module-ref";

type Params = ModuleParams & { revision: string };

/** What Kinora was asked about the update to this revision, and what she said. With `wait`, an answer with nothing newer than `after` holds on for news. */
export const GET = defineRoute({
  input: z.object({ after: z.coerce.number().int().optional(), wait: z.string().optional() }),
  handler: async ({ after, wait }, params: Params): Promise<AskedNews> => helperAsks().news(await moduleOf(params), revisionOf(params), { after, waitMs: wait === undefined ? 0 : RUN_NEWS_WAIT_MS }),
});

/** Asks Kinora question `question` of the update, as it is with these answers, for the window that builds. Her answer waits for the engineer's. */
export const POST = builderChangeRoute(
  { question: z.string().min(1), answers: UpdateAnswers, model: RunModel.optional(), effort: RunEffort.default(DEFAULT_RUN_CHOICE.effort), ask: z.boolean().default(DEFAULT_RUN_CHOICE.ask) },
  (module, window, { question, answers, ...choice }, params: Params) => helperBuilders().asBuilder(module, window, (held) => helperAsks().start(held, revisionOf(params), question, answers, choice)),
);

/** Stops Kinora on one question, for the window that builds. */
export const DELETE = defineRoute({
  input: z.object({ window: WindowId, question: z.string().min(1) }),
  handler: async ({ window, question }, params: Params) => {
    const about = await moduleOf(params);
    await helperBuilders().asBuilderEvenAway(about, window, () => helperAsks().stop(about, revisionOf(params), question));
  },
});
