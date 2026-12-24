import { say } from "@kinemate/words";
import { clearLocalCopies, KinemateError } from "@kinemate/workspace";
import { helperRuns } from "@/server/ai-runs";
import { defineRoute } from "@/server/define-route";
import { helperJobs } from "@/server/jobs";

/**
 * Deletes this computer's local copies: STEP copies, fast reopen copies and what crashed imports
 * left. Not while processing runs, because the worker reads them. An AI run goes on.
 */
export const DELETE = defineRoute({
  handler: async () => {
    if (helperJobs().busy()) throw new KinemateError("PROCESSING", say("errors.processing"));
    await clearLocalCopies(helperRuns().goesOn);
  },
});
