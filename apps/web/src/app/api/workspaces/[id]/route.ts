import { deleteWorkspace, findWorkspacePath, listModules } from "@kinemate/workspace";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";

/** Deletes a workspace folder for everyone, once nobody else builds any of its modules. */
export const DELETE = defineRoute({
  handler: async (_: undefined, { id }: { id: string }) => {
    const root = await findWorkspacePath(id);
    const { modules, broken } = await listModules(root);
    // A module whose module.json is damaged can still be built, so its lock is checked too.
    await helperBuilders().clearWorkspace(root, [...modules, ...broken.map(({ folder }) => ({ id: folder, name: folder }))]);
    await deleteWorkspace(root, id);
  },
});
