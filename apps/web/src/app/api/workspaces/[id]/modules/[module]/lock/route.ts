import { LockAction } from "@kinemate/schema";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams as Params, moduleOf, WindowId } from "@/server/module-ref";

/** How the module's lock looks to one window. Screens ask every few seconds. */
export const GET = defineRoute({
  input: z.object({ window: WindowId }),
  handler: async ({ window }, params: Params) => helperBuilders().state(await moduleOf(params, { cached: true }), window),
});

/** Starts building, stops building or takes over, for one window. Answers with the new state. */
export const POST = defineRoute({
  input: z.object({ window: WindowId, action: LockAction }),
  handler: async ({ window, action }, params: Params) => helperBuilders().act(await moduleOf(params), window, action),
});
