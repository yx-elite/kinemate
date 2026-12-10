import { Up } from "@kinemate/schema";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, WindowId } from "@/server/module-ref";

/** Saves the up axis the builder chose for the module, or takes the choice back with null, for the window that builds. */
export const POST = defineRoute({
  input: z.object({ window: WindowId, up: Up.nullable() }),
  handler: async ({ window, up }, params: ModuleParams) =>
    helperBuilders().changeLook(await moduleOf(params), window, (look) => ({ ...look, up: up ?? undefined })),
});
