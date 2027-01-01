import { defineRoute } from "@/server/define-route";
import { removeDownload, sampleStates } from "@/server/samples";

/** Deletes a sample's download, to get its room back. */
export const DELETE = defineRoute({
  handler: async (_, { id }: { id: string }) => {
    await removeDownload(id);
    return sampleStates();
  },
});
