import { ProviderKind } from "@kinemate/schema";
import { z } from "zod";
import { aiModels } from "@/server/ai-models";
import { defineRoute } from "@/server/define-route";

/** The models an AI offers, for the model menu in the chat and in Settings: `kind`'s, or those of the one you chose. */
export const GET = defineRoute({ input: z.object({ kind: ProviderKind.optional() }), handler: ({ kind }) => aiModels(kind) });
