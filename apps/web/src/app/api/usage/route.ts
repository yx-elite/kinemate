import { loadSettings, usageSummary } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/** This computer's AI runs added up for today, this week and this month, with the newest runs, for Settings. */
export const GET = defineRoute({ handler: async () => usageSummary(new Date(), (await loadSettings()).provider?.kind) });
