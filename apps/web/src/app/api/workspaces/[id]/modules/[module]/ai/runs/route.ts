import { ChosenRef, ChosenShot, ChosenStep, CycleId, DEFAULT_RUN_CHOICE, RunEffort, RunModel, SentLine } from "@kinemate/schema";
import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute } from "@/server/module-ref";

/**
 * Sends the engineer's message to Kinora in the module, for the window that builds: a new chat, or
 * the next turn of `chat`, the module's current one. With `from`, you edited what you sent in that
 * turn of `chat`: a new chat goes on from the turns before it. With `find`, it asks to find what moves, and
 * the message is a hint. Also the model and effort they chose, and whether every tool use asks
 * first, and the steps and the shots of the tour they chose and the parts and groups they pointed at,
 * which the message is about. `cycle` is the one that was open, which all of the turn is about, or the main one. `line` is the tour as the page shows it: only the page can make the one
 * from the motion. `id` is the one the page gave the message, to know it again. With no model, the AI's own default. `recorded` plays the sample's recorded run. One run at a time on a machine; other machines may have theirs.
 */
export const POST = builderChangeRoute(
  {
    id: z.uuid().optional(),
    message: z.string().max(2000),
    find: z.boolean().default(false),
    chat: z.uuid().optional(),
    from: z.number().int().min(0).optional(),
    model: RunModel.optional(),
    effort: RunEffort.default(DEFAULT_RUN_CHOICE.effort),
    ask: z.boolean().default(DEFAULT_RUN_CHOICE.ask),
    steps: z.array(ChosenStep).max(20).optional(),
    shots: z.array(ChosenShot).max(20).optional(),
    refs: z.array(ChosenRef).max(20).optional(),
    cycle: CycleId.optional(),
    line: SentLine.optional(),
    recorded: z.boolean().optional(),
  },
  (module, window, { message, model, effort, ask, ...sent }) => helperBuilders().asBuilder(module, window, (held) => helperRuns().start(held, message, { model, effort, ask }, sent)),
);
