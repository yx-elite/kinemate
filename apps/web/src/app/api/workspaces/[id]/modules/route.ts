import { addModule, findWorkspacePath } from "@kinemate/workspace";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { WindowId } from "@/server/module-ref";

/**
 * Adds a module. A screen sends its `window`, and the person who added the module builds it at once
 * in that window, so they can import a STEP file straight away.
 */
export const POST = defineRoute({
  input: z.object({ name: z.string(), window: WindowId.optional() }),
  handler: async ({ name, window }, { id }: { id: string }) => {
    const root = await findWorkspacePath(id);
    const added = await addModule(root, name);
    // The module is made either way. If its lock can't be taken, such as on a drive that just went
    // away, the page offers Start building as usual.
    if (window) await helperBuilders().act({ root, moduleId: added.id }, window, "take").catch((error: unknown) => console.error("Kinemate couldn't start building the new module:", error));
    return added;
  },
});
