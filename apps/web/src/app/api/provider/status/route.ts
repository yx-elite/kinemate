import { providerEntry } from "@kinemate/ai";
import { ProviderKind } from "@kinemate/schema";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

/**
 * One AI as Settings lists it, chosen or not: installed, signed in or on a saved key, and where it
 * runs. It never asks the AI anything. The screen asks for each by itself, so a slow program holds up only its own row.
 */
export const GET = defineRoute({ input: z.object({ kind: ProviderKind }), handler: ({ kind }) => providerEntry(kind) });
