import { JobKind, RevisionId } from "@kinemate/schema";
import { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { defineRoute } from "@/server/define-route";
import { helperJobs } from "@/server/jobs";
import { type ModuleParams as Params, moduleListRoute, moduleOf, WindowId } from "@/server/module-ref";

/** The module's jobs on this computer, then those other computers run. Screens ask often while one runs. */
export const GET = moduleListRoute((root, moduleId) => helperJobs().list({ root, moduleId }), { cached: true });

/** Runs a job on a revision, for the window that builds, unless its result is saved. Answers with the jobs. */
export const POST = defineRoute({
  input: z.object({ window: WindowId, revision: RevisionId, kind: JobKind }),
  handler: async ({ window, revision, kind }, params: Params) => {
    const found = await moduleOf(params);
    await helperBuilders().startJob(found, window, revision, kind);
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
