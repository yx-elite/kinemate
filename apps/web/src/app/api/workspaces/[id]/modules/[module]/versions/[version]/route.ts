import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, WindowId } from "@/server/module-ref";

/** Deletes one version, for the window that builds. Its number is never used again. */
export const DELETE = defineRoute({
  input: z.object({ window: WindowId }),
  handler: async ({ window }, params: ModuleParams & { version: string }) => {
    await helperBuilders().deleteVersion(await moduleOf(params), window, decodeURIComponent(params.version));
  },
});
