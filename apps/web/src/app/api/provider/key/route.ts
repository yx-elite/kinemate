import { deleteApiKey, KeychainError } from "@kinemate/ai";
import { KinemateError, saveProvider } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/** Removes the saved API key. Without it the AI can't be reached, so it goes back to not chosen. */
export const DELETE = defineRoute({
  handler: async () => {
    try {
      await deleteApiKey();
    } catch (error) {
      if (error instanceof KeychainError) throw new KinemateError("KEYCHAIN", error.message);
      throw error;
    }
    await saveProvider(null);
  },
});
