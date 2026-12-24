import path from "node:path";
import { type ProviderKind, type Tokens, type UsageBucket, UsageLine, UsageQuery, type UsageReport, type UsageSummary, sumPrices, type UsageTotal } from "@kinemate/schema";
import { appendJsonLine, readJsonLines } from "./fs/json-lines.ts";
import { settingsFolder } from "./settings-store.ts";

/** How many runs the summary lists. */
const RECENT = 20;

/** How many runs one page of the Usage page lists. */
export const USAGE_PAGE = 15;

/**
 * The model a run used, for its usage line: the one chosen when the run used it, else the one it
 * used most, by its tokens, such as a program's own default or the model it kept when it doesn't
 * offer the one chosen. The one chosen when the run told no tokens.
 */
export function usedModel(chosen: string | undefined, models: Readonly<Record<string, Tokens>>): string | undefined {
  const used = Object.entries(models).filter(([model, tokens]) => model && tokenCount(tokens) > 0);
  if (chosen && used.some(([model]) => model === chosen)) return chosen;
  return used.sort((a, b) => tokenCount(b[1]) - tokenCount(a[1]))[0]?.[0] ?? chosen;
}

/** usage.jsonl, next to settings.json: one line per ended AI run on this computer. */
export const usagePath = () => path.join(settingsFolder(), "usage.jsonl");

/** Adds one ended run to this computer's usage file. */
export function addUsage(line: UsageLine): Promise<void> {
  return appendJsonLine(usagePath(), UsageLine.parse(line));
}

/**
 * This computer's runs added up for today, this week from Monday and this month, by this
 * computer's clock at `now`, with the newest runs and each window of the plan's limit as the newest
 * run that saw it left it. With `adapter`, the totals and the limits are that AI's runs only, so
 * one AI's spending or plan never shows as another's: the same numbers as the Usage page kept to
 * that provider. A line cut short by a crash is skipped.
 */
export async function usageSummary(now = new Date(), adapter?: ProviderKind): Promise<UsageSummary> {
  const lines = await readJsonLines(usagePath(), UsageLine);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // getDay() is 0 on Sunday, and a week starts on Monday.
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const since = (start: Date) => total(lines.filter((line) => new Date(line.at) >= start && (!adapter || line.adapter === adapter)));
  const newestFirst = lines.toReversed();
  const seen = newestFirst.find((line) => line.limit && (!adapter || line.adapter === adapter));
  return {
    today: since(today),
    week: since(monday),
    month: since(month),
    recent: newestFirst.slice(0, RECENT),
    limits: seen?.limit ? (seen.windows ?? [seen.limit]).map((window) => ({ ...window, seenAt: seen.at })) : [],
  };
}

function total(lines: UsageLine[]): UsageTotal {
  const tokens = { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 };
  for (const line of lines) for (const key of ["in", "out", "cacheRead", "cacheWrite"] as const) tokens[key] += line.tokens[key];
  return { ...sumPrices(lines), tokens };
}

/**
 * The Usage page for `query`: the runs of the last 7 or 30 days, by day, or of the last 12 months,
 * by month, counted by this computer's clock at `now` and kept to the provider, workspace, model
 * and end asked for. The split by provider leaves out only the provider asked for, so it always
 * shows every provider. A line cut short by a crash is skipped.
 */
export async function usageReport(query: UsageQuery = {}, now = new Date()): Promise<UsageReport> {
  const { range, page, ...keep } = UsageQuery.parse(query);
  const starts = range === "12m" ? monthStarts(now, 12) : dayStarts(now, range === "7d" ? 7 : 30);
  const inRange = (await readJsonLines(usagePath(), UsageLine)).filter((line) => new Date(line.at) >= starts[0]);
  const kept = (line: UsageLine, provider = keep.provider) =>
    (!provider || line.adapter === provider) &&
    (!keep.workspace || line.workspace.id === keep.workspace) &&
    (!keep.model || line.model === keep.model) &&
    (!keep.ended || line.ended === keep.ended);
  const lines = inRange.filter((line) => kept(line));
  const newestFirst = lines.toReversed();
  const pages = Math.max(1, Math.ceil(lines.length / USAGE_PAGE));
  const shown = Math.min(page, pages);
  const providers = unique(inRange.map((line) => line.adapter));
  return {
    range,
    total: total(lines),
    seconds: lines.reduce((sum, line) => sum + line.seconds, 0),
    byProvider: providers.map((provider) => ({ provider, total: total(inRange.filter((line) => line.adapter === provider && kept(line, provider))) })),
    buckets: starts.map((start, index) => bucket(start, lines.filter((line) => new Date(line.at) >= start && (index + 1 === starts.length || new Date(line.at) < starts[index + 1])))),
    runs: newestFirst.slice((shown - 1) * USAGE_PAGE, shown * USAGE_PAGE),
    count: lines.length,
    workspaces: unique(lines.map((line) => line.workspace.id)).length,
    page: shown,
    pages,
    choices: {
      providers,
      workspaces: [...new Map(inRange.map((line) => [line.workspace.id, line.workspace])).values()].sort((a, b) => a.name.localeCompare(b.name)),
      models: unique(inRange.flatMap((line) => (line.model ? [line.model] : []))).sort(),
    },
  };
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

/** The starts of the last `count` days, today last, at midnight by this computer's clock. */
function dayStarts(now: Date, count: number): Date[] {
  return Array.from({ length: count }, (_, index) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - index)));
}

/** The starts of the last `count` months, this month last. */
function monthStarts(now: Date, count: number): Date[] {
  return Array.from({ length: count }, (_, index) => new Date(now.getFullYear(), now.getMonth() - (count - 1 - index), 1));
}

/** A day or month by this computer's clock, as `YYYY-MM-DD`. */
function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function bucket(start: Date, lines: UsageLine[]): UsageBucket {
  const sum = total(lines);
  return { start: localDate(start), runs: sum.runs, usd: sum.usd, usdExact: sum.estimated + sum.unpriced === 0, unpriced: sum.unpriced, tokens: tokenCount(sum.tokens) };
}

/** Every token of a run or total: what went in, what came out, and what was read from or written to the cache. */
function tokenCount(tokens: Tokens): number {
  return tokens.in + tokens.out + tokens.cacheRead + tokens.cacheWrite;
}

