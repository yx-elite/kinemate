import { deleteProviderKey, KeychainError, saveProviderKey } from "@kinemate/ai";
import { CheckRequest, isClaude, ProviderKind } from "@kinemate/schema";
import { dropProvider, KinemateError, loadSettings } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

/**
 * Removes the saved API key of one AI: `kind`, or the one you chose. Claude Code in API key mode
 * can't reach the AI without it, so when it is the one you chose, the AI goes back to not chosen;
 * the others go back to their own sign-in. Both Claude ways share one key, so removing it through
 * either ends the API key way. The choice is read again once the key is gone, so an AI chosen
 * meanwhile, such as in another window, stays.
 */
export const DELETE = defineRoute({
  input: z.object({ kind: ProviderKind.optional() }).optional(),
  handler: async (input) => {
    const chosen = (await loadSettings()).provider?.kind;
    const kind = input?.kind ?? chosen ?? "api-key";
    try {
      await deleteProviderKey(kind);
    } catch (error) {
      if (error instanceof KeychainError) throw new KinemateError("KEYCHAIN", error.message);
      throw error;
    }
    if (isClaude(kind)) await dropProvider((now) => now === "api-key");
  },
});

/**
 * Saves the API key typed for one AI in the keychain, once its test question passed with it. The
 * screen sends it only for its newest try, so a test that answers late never puts an older key over
 * a newer one. Claude Code saves its key with its own "key-saved" tick instead.
 */
export const POST = defineRoute({
  input: z.object({ kind: ProviderKind, apiKey: CheckRequest.shape.apiKey.unwrap() }),
  handler: ({ kind, apiKey }) => saveProviderKey(kind, apiKey),
});
