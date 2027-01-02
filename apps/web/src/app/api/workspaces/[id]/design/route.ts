import { addModule, findWorkspacePath } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { startDesign } from "@/server/make";
import { WindowId } from "@/server/module-ref";
import { Said } from "@/server/talk-route";

/** Makes a module and starts its design with the engineer's first words, in one go: when that can't start, no module is left behind. */
export const POST = defineRoute({
  input: z.object({ name: z.string(), window: WindowId, ...Said }),
  handler: async ({ name, window, ...said }, { id }: { id: string }) => {
    const root = await findWorkspacePath(id);
    return startDesign(id, () => addModule(root, name), root, window, said);
  },
});
