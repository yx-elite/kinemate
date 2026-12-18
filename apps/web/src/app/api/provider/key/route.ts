import { deleteProviderKey, KeychainError } from "@kinemate/ai";
import { KinemateError, loadSettings, saveProvider } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/**
 * Removes the saved API key of the AI you chose. Claude Code in API key mode can't reach the AI
 * without it, so it goes back to not chosen; the others go back to their own sign-in.
 */
export const DELETE = defineRoute({
  handler: async () => {
    const kind = (await loadSettings()).provider?.kind ?? "api-key";
    let needsKey: boolean;
    try {
      ({ needsKey } = await deleteProviderKey(kind));
    } catch (error) {
      if (error instanceof KeychainError) throw new KinemateError("KEYCHAIN", error.message);
      throw error;
    }
    if (needsKey) await saveProvider(null);
  },
});
