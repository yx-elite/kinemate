import { quietStatus } from "@kinemate/ai";
import { ProviderKind } from "@kinemate/schema";
import { loadSettings, saveProvider } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

/** The quiet status for the AI button and Settings. It never asks the AI anything. */
export const GET = defineRoute({ handler: async () => quietStatus((await loadSettings()).provider) });

/** The AI whose ticks just passed becomes the one you use: in Settings once they pass, on the welcome page with Continue. */
export const POST = defineRoute({ input: z.object({ kind: ProviderKind }), handler: async ({ kind }) => void (await saveProvider({ kind })) });
