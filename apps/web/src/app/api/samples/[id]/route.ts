import { defineRoute } from "@/server/define-route";
import { cancelSample, sampleStates, startSample } from "@/server/samples";

/** Starts downloading a sample. The page asks GET /api/samples for its progress. */
export const POST = defineRoute({
  handler: async (_, { id }: { id: string }) => {
    await startSample(id);
    return sampleStates();
  },
});

/** Cancels the sample's download. */
export const DELETE = defineRoute({ handler: async (_, { id }: { id: string }) => void cancelSample(id) });
