import { RevisionId } from "@kinemate/schema";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { helperJobs } from "@/server/jobs";
import { type ModuleParams as Params, moduleListRoute, moduleOf, WindowId } from "@/server/module-ref";

/** The module's jobs on this computer. Screens ask once a second while one runs. */
export const GET = moduleListRoute(async (root, moduleId) => helperJobs().list({ root, moduleId }));

/** Makes the parts tree of a revision, for the window that builds, unless it has one. Answers with the jobs. */
export const POST = defineRoute({
  input: z.object({ window: WindowId, revision: RevisionId }),
  handler: async ({ window, revision }, params: Params) => {
    const found = await moduleOf(params);
    await helperBuilders().scan(found, window, revision);
    return helperJobs().list(found);
  },
});

/** Cancels a job, for the window that builds. Answers once its worker has ended. */
export const DELETE = defineRoute({
  input: z.object({ window: WindowId, job: z.uuid() }),
  handler: async ({ window, job }, params: Params) => {
    await helperBuilders().cancelJob(await moduleOf(params), window, job);
  },
});
