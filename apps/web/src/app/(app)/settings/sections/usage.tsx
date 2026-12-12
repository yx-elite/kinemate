import { USAGE_PAGE, usageReport } from "@kinemate/workspace";
import { UsagePage } from "@/components/usage/usage-page";

/** Settings › Usage: the last 30 days of runs on this computer, and the filters to look at others. */
export async function UsageSection() {
  return <UsagePage initial={await usageReport()} pageSize={USAGE_PAGE} />;
}
