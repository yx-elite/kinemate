import { findWorkspacePath, listModules } from "@kinemate/workspace";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";

/** Deletes a workspace folder for everyone, once nobody else builds any of its modules. */
export const DELETE = defineRoute({
  handler: async (_: undefined, { id }: { id: string }) => {
    const root = await findWorkspacePath(id);
    // A module whose module.json is damaged can still be built, so its lock is checked too.
    const all = async () => {
      const { modules, broken } = await listModules(root);
      return [...modules, ...broken.map(({ folder }) => ({ id: folder, name: folder }))];
    };
    const builders = helperBuilders();
    await builders.clearWorkspace(root, await all());
    // Stopping took a moment: a teammate may have started building, or added a module, meanwhile.
    const modules = await all();
    await builders.nobodyElseBuilds(root, modules);
    await builders.deleteWorkspace(root, id, modules);
  },
});
