import { HISTORY_MOST } from "@kinemate/schema";
import { HISTORY_PAGE, listHistory } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { moduleOf, type ModuleParams } from "@/server/module-ref";

/**
 * What happened to the module, newest first: who built, stopped, took over, saved, restored and
 * deleted versions, and how many events there are in all. `limit` asks for more than the newest
 * page, as "Show more" does. Anyone can look.
 */
export const GET = defineRoute({
  input: z.object({ limit: z.coerce.number().int().min(1).max(HISTORY_MOST).optional() }),
  handler: async ({ limit = HISTORY_PAGE }, params: ModuleParams) => {
    const { root, moduleId } = await moduleOf(params);
    return listHistory(root, moduleId, limit);
  },
});
