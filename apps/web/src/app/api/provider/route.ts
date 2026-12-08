import { quietStatus } from "@kinemate/ai";
import { loadSettings } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/** The quiet status for the AI button and Settings. It never asks the AI anything. */
export const GET = defineRoute({ handler: async () => quietStatus((await loadSettings()).provider) });
