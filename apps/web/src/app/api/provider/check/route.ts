import { runCheck } from "@kinemate/ai";
import { CheckRequest } from "@kinemate/schema";
import { defineRoute } from "@/server/define-route";

/**
 * Runs one tick. The screen asks for one tick at a time, so they appear one by one. It never saves
 * the way it tests: the screen does, with `POST provider`, once the last tick passed while it still
 * shows them, so a test that answers after you looked away changes nothing.
 */
export const POST = defineRoute({ input: CheckRequest, handler: ({ mode, step, apiKey }) => runCheck(step, { mode, apiKey }) });
