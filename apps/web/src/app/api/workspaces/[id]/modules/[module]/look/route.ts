import { Light, Quality, Up } from "@kinemate/schema";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, WindowId } from "@/server/module-ref";

/**
 * Saves what the builder chose for how the module shows, for the window that builds: the up axis,
 * the light, the quality, or several. Null takes a choice back. What the request leaves out stays as it is.
 */
export const POST = defineRoute({
  input: z.object({ window: WindowId, up: Up.nullable().optional(), light: Light.nullable().optional(), quality: Quality.nullable().optional() }),
  handler: async ({ window, up, light, quality }, params: ModuleParams) =>
    helperBuilders().changeLook(await moduleOf(params), window, (look) => ({
      ...look,
      ...(up !== undefined && { up: up ?? undefined }),
      ...(light !== undefined && { light: light ?? undefined }),
      ...(quality !== undefined && { quality: quality ?? undefined }),
    })),
});
