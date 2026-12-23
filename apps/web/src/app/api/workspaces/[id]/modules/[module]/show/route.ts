import { modulePaths } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { showInFolder } from "@/server/show-in-folder";

/** Shows the module's folder in Finder or Explorer, on the computer the helper runs on. */
export const POST = defineRoute({
  input: z.object({}),
  handler: async (_, params: ModuleParams) => {
    const { root, moduleId } = await moduleOf(params);
    return showInFolder(modulePaths(root, moduleId).root);
  },
});
