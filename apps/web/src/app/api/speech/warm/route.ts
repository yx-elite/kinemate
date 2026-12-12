import { defineRoute } from "@/server/define-route";
import { warmSpeech } from "@/server/speech";

/** Loads the chosen speech model before you speak. The chat bar asks when it shows. */
export const POST = defineRoute({ handler: warmSpeech });
