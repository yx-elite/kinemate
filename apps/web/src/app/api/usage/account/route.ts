import { defineRoute } from "@/server/define-route";
import { usageAccount } from "@/server/usage-account";

/** Which AI you chose, and its plan with every window of its limit, read from its program, such as your Claude Code. */
export const GET = defineRoute({ handler: () => usageAccount() });
