import { nameProblem } from "@kinemate/schema";
import { findWorkspacePath, ModuleNotFoundError } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "./define-route";

/** A module in a workspace folder. `moduleId` is its folder name. */
export type ModuleRef = { root: string; moduleId: string };
/** The dynamic parts of every module route: /api/workspaces/[id]/modules/[module]/… */
export type ModuleParams = { id: string; module: string };

/** Each browser window sends its own id, so only one window builds. */
export const WindowId = z.uuid();

/** A revision's folder name, such as "rev01". Nothing else reaches a path. */
export const RevisionId = z.string().regex(/^rev\d{2,}$/);

/** The module a route is about. */
export async function moduleOf({ id, module }: ModuleParams): Promise<ModuleRef> {
  // Module ids never hold "%", so decoding twice does no harm.
  const moduleId = decodeURIComponent(module);
  // The id comes from a web address. A name with a slash or a leading dot could reach outside the workspace.
  if (nameProblem(moduleId)) throw new ModuleNotFoundError();
  return { root: await findWorkspacePath(id), moduleId };
}

/** A GET route that lists something in a module, such as its revisions. Anyone can look. */
export function moduleListRoute(list: (root: string, moduleId: string) => Promise<unknown>) {
  return defineRoute({
    handler: async (_, params: ModuleParams) => {
      const { root, moduleId } = await moduleOf(params);
      return list(root, moduleId);
    },
  });
}
