import { RevisionId } from "@kinemate/schema";
import { readCache, RevisionNotFoundError } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf } from "@/server/module-ref";

/** The parts tree of one revision, or null until its scan has made it. Anyone can look. */
export const GET = defineRoute({
  handler: async (_, params: ModuleParams & { revision: string }) => {
    const { root, moduleId } = await moduleOf(params);
    const revision = RevisionId.safeParse(params.revision);
    if (!revision.success) throw new RevisionNotFoundError();
    return readCache(root, moduleId, revision.data, "tree");
  },
});
