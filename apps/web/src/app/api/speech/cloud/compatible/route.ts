import { sharesKey, SpeechService } from "@kinemate/schema";
import { serviceUrlProblem } from "@kinemate/speech";
import { KinemateError, loadSettings, saveVoice } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { deleteSpeechKey, removeCloud, setUpCloud, speechState } from "@/server/speech";

/** Sets up an OpenAI-compatible speech service. Without `key`, a key saved before stays, unless it was for another address. */
export const PUT = defineRoute({
  input: SpeechService.extend({ baseUrl: z.string().trim().max(500), key: z.string().trim().max(500).optional() }),
  handler: async ({ baseUrl, model, key }) => {
    const problem = serviceUrlProblem(baseUrl);
    if (problem) throw new KinemateError("BAD_ADDRESS", problem);
    const { service } = (await loadSettings()).voice;
    // Before the new address is saved, so the old key can never go there, also when a later step fails.
    if (!service || !sharesKey(service.baseUrl, baseUrl)) await deleteSpeechKey("compatible");
    await saveVoice({ service: { baseUrl, model } });
    await setUpCloud("compatible", key);
    return speechState();
  },
});

/** Forgets the service, its address and its key. */
export const DELETE = defineRoute({ handler: () => removeCloud("compatible") });
