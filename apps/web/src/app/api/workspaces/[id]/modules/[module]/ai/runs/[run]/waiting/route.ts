import { LineChange, SendWaiting } from "@kinemate/schema";
import { z } from "zod";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, WindowId } from "@/server/module-ref";

/**
 * Changes the line of messages that wait for Kinora in the chat, for the window that builds: one change at a time, in the
 * module's queue. `send` sends the messages `ids` now, all of them or one.
 */
export const POST = defineRoute({
  input: LineChange.or(SendWaiting).and(z.object({ window: WindowId })),
  handler: async ({ window, ...change }, params: ModuleParams & { run: string }) => {
    const where = await moduleOf(params);
    if (change.do === "send") return helperBuilders().asBuilder(where, window, (held) => helperRuns().sendNow(held, params.run, change.ids, change.waits));
    return helperBuilders().asBuilderEvenAway(where, window, () => helperRuns().line(where, params.run, change));
  },
});
