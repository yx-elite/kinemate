import { fastenerList, fastenerName, readFasteners, withMark } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, type ModuleParams, moduleOf, revisionOf } from "@/server/module-ref";

type Params = ModuleParams & { revision: string };

/** The fasteners of one revision, with the builder's answers, or null until processing has made its part list. Anyone can look. */
export const GET = defineRoute({
  handler: async (_, params: Params) => {
    const { root, moduleId } = await moduleOf(params);
    return readFasteners(root, moduleId, revisionOf(params));
  },
});

/**
 * Saves the builder's answer for the part at `path`, for the window that builds: a fastener or
 * not, or null to take it back. It holds for every part of the same name. Gives the new list.
 */
export const POST = builderChangeRoute({ path: z.string().min(1), fastener: z.boolean().nullable() }, async (module, window, { path, fastener }, params: Params) => {
  const { name, parts } = await fastenerName(module.root, module.moduleId, revisionOf(params), path);
  const look = await helperBuilders().changeLook(module, window, (saved) => ({ ...saved, fasteners: withMark(saved.fasteners, name, fastener) }));
  return fastenerList(parts, look.fasteners);
});
