import { listVersions } from "@kinemate/workspace";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams as Params, moduleListRoute, moduleOf, WindowId } from "@/server/module-ref";

/** The module's saved versions, newest first. */
export const GET = moduleListRoute(listVersions);

/** Saves the module as its next version, for the window that builds. */
export const POST = defineRoute({
  input: z.object({ window: WindowId }),
  handler: async ({ window }, params: Params) => helperBuilders().saveVersion(await moduleOf(params), window),
});
