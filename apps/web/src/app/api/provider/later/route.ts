import { skipWelcome } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/** "Set up later" on the welcome page: go on without the AI, and don't ask again. */
export const POST = defineRoute({ handler: async () => void (await skipWelcome()) });
