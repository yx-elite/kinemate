import { CycleId, nameProblem, RevisionId } from "@kinemate/schema";
import { type CacheKind, findWorkspacePath, ModuleNotFoundError, readCache, readCacheText, RevisionNotFoundError } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "./define-route";

/** A module in a workspace folder. `moduleId` is its folder name. */
export type ModuleRef = { root: string; moduleId: string };
/** The key a module goes by in the helper's lists: two folders can hold a module of the same id. */
export const moduleKey = ({ root, moduleId }: ModuleRef) => JSON.stringify([root, moduleId]);
/** The dynamic parts of every module route: /api/workspaces/[id]/modules/[module]/… */
export type ModuleParams = { id: string; module: string };

/** Each browser window sends its own id, so only one window builds. */
export const WindowId = z.uuid();

/** The revision a route is about, such as "rev01". */
export function revisionOf({ revision }: { revision: string }): string {
  const found = RevisionId.safeParse(revision);
  if (!found.success) throw new RevisionNotFoundError();
  return found.data;
}

/** The module a route is about. Pass `{ cached: true }` strictly for read-only polling routes. */
export async function moduleOf({ id, module: moduleId }: ModuleParams, options?: { cached?: boolean }): Promise<ModuleRef> {
  // Next.js has decoded the id already. It comes from a web address: a name with a slash or a leading dot could reach outside the workspace.
  if (nameProblem(moduleId)) throw new ModuleNotFoundError();
  return { root: await findWorkspacePath(id, options), moduleId };
}

/** A DELETE route that changes a module, for the window that builds it, such as deleting a version. */
export function builderDeleteRoute<P extends ModuleParams>(change: (module: ModuleRef, window: string, params: P) => Promise<void>) {
  return defineRoute({
    input: z.object({ window: WindowId }),
    handler: async ({ window }, params: P) => change(await moduleOf(params), window, params),
  });
}

/**
 * A POST route that changes a module, for the window that builds it, such as its look. `input` is
 * what the request sends besides its window, and `change` gets it, checked, and the route's params.
 */
export function builderChangeRoute<S extends z.ZodRawShape, P extends ModuleParams = ModuleParams>(input: S, change: (module: ModuleRef, window: string, body: z.output<z.ZodObject<S>>, params: P) => Promise<unknown>) {
  return defineRoute({
    input: z.object(input).and(z.object({ window: WindowId })),
    handler: async ({ window, ...body }, params: P) => change(await moduleOf(params), window, body as z.output<z.ZodObject<S>>, params),
  });
}

/** A GET route that reads something in a module, such as its revisions, or a version's motion with the route's params. Anyone can look. */
export function moduleListRoute<P extends ModuleParams = ModuleParams>(list: (root: string, moduleId: string, params: P) => Promise<unknown>, options?: { cached?: boolean }) {
  return defineRoute({
    handler: async (_, params: P) => {
      const { root, moduleId } = await moduleOf(params, options);
      return list(root, moduleId, params);
    },
  });
}

/** A GET route that reads the motion of one cycle, named by `cycle` in the address, or of the main one. Anyone can look. */
export function cycleRoute<P extends ModuleParams = ModuleParams>(read: (root: string, moduleId: string, cycle: string | undefined, params: P) => Promise<unknown>) {
  return defineRoute({
    input: z.object({ cycle: CycleId.optional() }),
    handler: async ({ cycle }, params: P) => {
      const { root, moduleId } = await moduleOf(params);
      return read(root, moduleId, cycle, params);
    },
  });
}

/** A GET route that reads one cache file of a revision, such as its parts tree, or null until it is made. Anyone can look. */
export function revisionCacheRoute(kind: CacheKind) {
  return defineRoute({
    handler: async (_, params: ModuleParams & { revision: string }) => {
      const { root, moduleId } = await moduleOf(params);
      if (kind === "tree") {
        const text = await readCacheText(root, moduleId, revisionOf(params), "tree");
        return text === null ? null : new Response(text, { headers: { "content-type": "application/json" } });
      }
      return readCache(root, moduleId, revisionOf(params), kind);
    },
  });
}
