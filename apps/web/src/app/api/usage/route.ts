import { loadSettings, usageSummary } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/**
 * This computer's AI runs added up for today, this week and this month, with the newest runs, for
 * Settings: those of the AI you chose, which the answer names.
 */
export const GET = defineRoute({
  handler: async () => {
    const provider = (await loadSettings()).provider?.kind ?? null;
    return { ...(await usageSummary(new Date(), provider ?? undefined)), provider };
  },
});
