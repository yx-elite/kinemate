import { defineRoute } from "@/server/define-route";
import { endLive } from "@/server/speech-live";

/** Ends a dictation: writes down the rest, and answers all of it as `{ text }`. */
export const POST = defineRoute({
  handler: async (_, { id }: { id: string }) => ({ text: await endLive(id) }),
});
