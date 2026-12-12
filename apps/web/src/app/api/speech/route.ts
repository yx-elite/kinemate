import { VoiceChange } from "@kinemate/schema";
import { saveVoice } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";
import { speechState } from "@/server/speech";

/** The speech models, where they are kept, what downloads, and your voice settings. */
export const GET = defineRoute({ handler: speechState });

/** Changes some voice settings and keeps the rest, then answers like GET. */
export const POST = defineRoute({
  input: VoiceChange,
  handler: async (change) => {
    await saveVoice(change);
    return speechState();
  },
});
