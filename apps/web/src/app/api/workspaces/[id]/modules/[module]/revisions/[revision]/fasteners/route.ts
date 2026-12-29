import { fastenerList, fastenerNames, readFasteners, withMarks } from "@kinemate/workspace";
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
 * Saves the builder's `answers` for parts, by their paths, for the window that builds: a fastener or
 * not, or null to take it back. Each holds for every part of the same name. Gives the new list.
 */
export const POST = builderChangeRoute({ answers: z.array(z.object({ path: z.string().min(1), fastener: z.boolean().nullable() })).min(1) }, async (module, window, { answers }, params: Params) => {
  const { names, parts } = await fastenerNames(module.root, module.moduleId, revisionOf(params), answers.map(({ path }) => path));
  const look = await helperBuilders().changeLook(module, window, (saved) => ({ ...saved, fasteners: withMarks(saved.fasteners, answers.map(({ fastener }, at) => ({ name: names[at], fastener }))) }));
  return fastenerList(parts, look.fasteners);
});
