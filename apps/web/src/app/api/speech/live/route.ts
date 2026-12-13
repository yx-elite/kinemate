import { LiveAsk } from "@kinemate/schema";
import { defineRoute } from "@/server/define-route";
import { startLiveSession } from "@/server/speech-live";

/**
 * Starts a dictation, and answers `{ id }`. The body may hold the workspace's and module's names,
 * for a better guess at them. Starting one ends the one before.
 */
export const POST = defineRoute({
  input: LiveAsk,
  handler: async ({ names }) => startLiveSession(names),
});
