import { compareRevisions } from "@kinemate/geometry";
import type { RevisionsCompared } from "@kinemate/schema";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, revisionOf } from "@/server/module-ref";

/** What changed from this revision to another one of the module, `to`. It only looks, so anyone can. */
export const GET = defineRoute({
  input: z.object({ to: z.string() }),
  handler: async (input, params: ModuleParams & { revision: string }): Promise<RevisionsCompared> => {
    const { root, moduleId } = await moduleOf(params);
    const [from, to] = [revisionOf(params), revisionOf({ revision: input.to })];
    const { changes, counts, parts, went, placement } = await compareRevisions(root, moduleId, from, to);
    return { from, to, changes, counts, parts, went: [...went], placement };
  },
});
