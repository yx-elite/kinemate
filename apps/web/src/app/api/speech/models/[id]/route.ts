import { defineRoute } from "@/server/define-route";
import { cancelOrDelete, speechState, startDownload } from "@/server/speech";

/** Starts downloading a speech model. The page asks GET /api/speech for its progress. */
export const POST = defineRoute({
  handler: async (_, { id }: { id: string }) => {
    startDownload(id);
    return speechState();
  },
});

/** Cancels the model's download, or deletes it once downloaded. */
export const DELETE = defineRoute({
  handler: async (_, { id }: { id: string }) => {
    await cancelOrDelete(id);
  },
});
