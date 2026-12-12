import { defineRoute } from "@/server/define-route";
import { usageAccount } from "@/server/usage-account";

/** Which AI you chose, and your Claude plan with every window of its limit, read from your Claude Code. */
export const GET = defineRoute({ handler: () => usageAccount() });
