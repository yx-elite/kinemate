import { defineRoute } from "@/server/define-route";
import { makeOf } from "@/server/make";
import { type ModuleParams, moduleOf } from "@/server/module-ref";

/** How the machine came to be, step by step, to play again. */
export const GET = defineRoute({
  handler: async (_: undefined, params: ModuleParams) => (await makeOf(await moduleOf(params, { cached: true }))).told(),
});
