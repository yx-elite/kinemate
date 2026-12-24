import { pinOf } from "@kinemate/schema";
import { forgetPins } from "@kinemate/workspace";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, builderDeleteRoute } from "@/server/module-ref";

/**
 * Renames the module, from any window of yours, while nobody else may build it. `seen` is the name
 * the screen showed, so a rename someone made first is never overwritten without asking.
 */
export const POST = builderChangeRoute({ seen: z.string(), name: z.string() }, async (module, _window, { seen, name }) => ({ name: await helperBuilders().renameModule(module, seen, name) }));

/** Deletes the whole module for everyone, from any window of yours, while nobody else may build it. */
export const DELETE = builderDeleteRoute(async (module, _window, { id }) => {
  await helperBuilders().deleteModule(module);
  // The module is gone, so a pin that stays behind must not say it isn't.
  await forgetPins(pinOf(id, module.moduleId)).catch(() => undefined);
});
