import { deleteProviderKey, KeychainError } from "@kinemate/ai";
import { isClaude, ProviderKind } from "@kinemate/schema";
import { KinemateError, loadSettings, saveProvider } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

/**
 * Removes the saved API key of one AI: `kind`, or the one you chose. Claude Code in API key mode
 * can't reach the AI without it, so when it is the one you chose, the AI goes back to not chosen;
 * the others go back to their own sign-in. Both Claude ways share one key, so removing it through
 * either ends the API key way.
 */
export const DELETE = defineRoute({
  input: z.object({ kind: ProviderKind.optional() }).optional(),
  handler: async (input) => {
    const chosen = (await loadSettings()).provider?.kind;
    const kind = input?.kind ?? chosen ?? "api-key";
    let needsKey: boolean;
    try {
      ({ needsKey } = await deleteProviderKey(kind));
    } catch (error) {
      if (error instanceof KeychainError) throw new KinemateError("KEYCHAIN", error.message);
      throw error;
    }
    if ((needsKey && (chosen ?? kind) === kind) || (chosen === "api-key" && isClaude(kind))) await saveProvider(null);
  },
});
