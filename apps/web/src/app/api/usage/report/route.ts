import { UsageQuery } from "@kinemate/schema";
import { usageReport } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/** The Usage page: this computer's runs of the last 7 days, 30 days or 12 months, added up, with one page of them. */
export const GET = defineRoute({ input: UsageQuery, handler: (query) => usageReport(query) });
