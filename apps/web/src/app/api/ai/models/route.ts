import { aiModels } from "@/server/ai-models";
import { defineRoute } from "@/server/define-route";

/** The models your Claude Code offers, for the model menu in the chat. */
export const GET = defineRoute({ handler: () => aiModels() });
