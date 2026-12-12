import path from "node:path";
import { UsageLine, type UsageSummary, type UsageTotal } from "@kinemate/schema";
import { appendJsonLine, readJsonLines } from "./fs/json-lines.ts";
import { settingsFolder } from "./settings-store.ts";

/** How many runs the summary lists. */
const RECENT = 20;

/** usage.jsonl, next to settings.json: one line per ended AI run on this computer. */
export const usagePath = () => path.join(settingsFolder(), "usage.jsonl");

/** Adds one ended run to this computer's usage file. */
export function addUsage(line: UsageLine): Promise<void> {
  return appendJsonLine(usagePath(), UsageLine.parse(line));
}

/**
 * This computer's runs added up for today, this week from Monday and this month, by this
 * computer's clock at `now`, with the newest runs and each window of the plan's limit as the newest
 * run that saw it left it. A line cut short by a crash is skipped.
 */
export async function usageSummary(now = new Date()): Promise<UsageSummary> {
  const lines = await readJsonLines(usagePath(), UsageLine);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // getDay() is 0 on Sunday, and a week starts on Monday.
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const since = (start: Date) => total(lines.filter((line) => new Date(line.at) >= start));
  const newestFirst = lines.toReversed();
  const seen = newestFirst.find((line) => line.limit);
  return {
    today: since(today),
    week: since(monday),
    month: since(month),
    recent: newestFirst.slice(0, RECENT),
    limits: seen?.limit ? (seen.windows ?? [seen.limit]).map((window) => ({ ...window, seenAt: seen.at })) : [],
  };
}

function total(lines: UsageLine[]): UsageTotal {
  const sum: UsageTotal = { runs: lines.length, usd: 0, tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 } };
  for (const line of lines) {
    sum.usd += line.usd;
    for (const key of ["in", "out", "cacheRead", "cacheWrite"] as const) sum.tokens[key] += line.tokens[key];
  }
  return sum;
}
