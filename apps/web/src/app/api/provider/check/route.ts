import { runCheck } from "@kinemate/ai";
import { CHECK_STEPS, CheckRequest } from "@kinemate/schema";
import { saveProvider } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/**
 * Runs one tick. The screen asks for one tick at a time, so they appear one by one. When the
 * last tick passes, every tick before it has too, so this way of talking to the AI is saved.
 */
export const POST = defineRoute({
  input: CheckRequest,
  handler: async ({ mode, step, apiKey }) => {
    const result = await runCheck(step, { mode, apiKey });
    if (result.ok && step === CHECK_STEPS[mode].at(-1)) await saveProvider({ kind: mode });
    return result;
  },
});
