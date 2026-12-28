import { BusyError, findWorkspacePath, listModules, moveWorkspaceFolder, NotAllowedError, renameWorkspace } from "@kinemate/workspace";
import type { RenamedWorkspace } from "@kinemate/schema";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";

/** Every module of the workspace at `root`. One whose module.json is damaged can still be built, so its lock counts too. */
const allModules = async (root: string) => {
  const { modules, broken } = await listModules(root);
  return [...modules, ...broken.map(({ folder }) => ({ id: folder, name: folder }))];
};

/**
 * Renames the workspace for everyone, and its folder with it. `seen` is the name the screen showed, so a rename someone made
 * first is never overwritten without asking. `kept` says why the folder keeps its old name for now: someone works in it, or
 * another program has a file of it open. Renaming it again to the same name tries the folder again.
 */
export const POST = defineRoute({
  input: z.object({ seen: z.string(), name: z.string() }),
  handler: async ({ seen, name }, { id }: { id: string }): Promise<RenamedWorkspace> => {
    const { name: renamed, root, folder } = await renameWorkspace(id, seen, name);
    if (!folder) return { name: renamed, kept: null };
    try {
      const moved = await helperBuilders().moveWorkspace(root, folder, await allModules(root), () => moveWorkspaceFolder(root, folder));
      return { name: renamed, kept: moved ? null : "building" };
    } catch (error) {
      if (error instanceof BusyError || error instanceof NotAllowedError) return { name: renamed, kept: "open" };
      throw error;
    }
  },
});

/** Moves a workspace folder to the Trash for everyone (or deletes it permanently when asked), once nobody else builds any of its modules. */
export const DELETE = defineRoute({
  input: z.object({ permanent: z.boolean().optional() }).optional(),
  handler: async (input, { id }: { id: string }) => {
    const root = await findWorkspacePath(id);
    const all = () => allModules(root);
    const builders = helperBuilders();
    await builders.clearWorkspace(root, await all());
    // Stopping took a moment: a teammate may have started building, or added a module, meanwhile.
    const modules = await all();
    await builders.nobodyElseBuilds(root, modules);
    await builders.deleteWorkspace(root, id, modules, { permanent: input?.permanent });
  },
});
