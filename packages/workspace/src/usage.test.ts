import { appendFile, readFile } from "node:fs/promises";
import type { UsageLine } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { useTempHome } from "./test-helpers.ts";
import { addUsage, USAGE_PAGE, usagePath, usageReport, usageSummary, usedModel } from "./usage.ts";

useTempHome();

const TOKENS = { in: 10, out: 200, cacheRead: 2000, cacheWrite: 500 };

/** One ended run at local time `at`, such as "2026-12-16T10:00". */
const run = (at: string, usd: number, extra: Partial<UsageLine> = {}): UsageLine => ({
  format: 1,
  at: new Date(at).toISOString(),
  workspace: { id: "w1", name: "Line A" },
  module: { id: "infeed", name: "Infeed" },
  adapter: "claude-code",
  model: "claude-opus-5-5",
  tokens: TOKENS,
  usd,
  usdExact: true,
  models: { "claude-opus-5-5": TOKENS },
  seconds: 60,
  ended: "done",
  ...extra,
});

describe("usage", () => {
  it("adds one line per run to usage.jsonl, next to settings.json", async () => {
    await addUsage(run("2026-12-16T10:00", 0.3));
    await addUsage(run("2026-12-16T11:00", 0.25));

    const lines = (await readFile(usagePath(), "utf8")).trim().split("\n");
    expect(lines.map((line) => JSON.parse(line).usd)).toEqual([0.3, 0.25]);
    expect(usagePath().startsWith(process.env.KINEMATE_HOME!)).toBe(true);
  });

  it("adds up today, this week from Monday and this month, by this computer's clock", async () => {
    // Wednesday 16 December 2026. Monday was the 14th.
    const now = new Date("2026-12-16T15:00");
    await addUsage(run("2026-11-30T10:00", 1)); // last month
    await addUsage(run("2026-12-13T10:00", 0.5)); // Sunday, last week
    await addUsage(run("2026-12-14T00:00", 0.25)); // Monday
    await addUsage(run("2026-12-16T09:00", 0.125)); // today

    const summary = await usageSummary(now);
    expect([summary.today.usd, summary.week.usd, summary.month.usd]).toEqual([0.125, 0.375, 0.875]);
    expect([summary.today.runs, summary.week.runs, summary.month.runs]).toEqual([1, 2, 3]);
    expect(summary.month.tokens).toEqual({ in: 30, out: 600, cacheRead: 6000, cacheWrite: 1500 });
    expect(summary.recent.map((line) => line.usd)).toEqual([0.125, 0.25, 0.5, 1]);
  });

  it("gives the plan's limit as the newest run that saw it left it", async () => {
    const limit = { window: "five_hour", used: 0.42, resetsAt: "2026-12-16T15:10:00.000Z", status: "allowed" } as const;
    await addUsage(run("2026-12-16T09:00", 0.3, { limit: { ...limit, used: 0.2 } }));
    await addUsage(run("2026-12-16T10:00", 0.3, { limit }));
    await addUsage(run("2026-12-16T11:00", 0.3, { adapter: "api-key" }));

    const seenAt = new Date("2026-12-16T10:00").toISOString();
    expect((await usageSummary(new Date("2026-12-16T12:00"))).limits).toEqual([{ ...limit, seenAt }]);

    // A newer run that saw every window gives them all.
    const weekly = { ...limit, window: "seven_day", used: 0.52 };
    await addUsage(run("2026-12-16T11:30", 0.3, { limit, windows: [limit, weekly] }));
    expect((await usageSummary(new Date("2026-12-16T12:00"))).limits).toEqual([
      { ...limit, seenAt: new Date("2026-12-16T11:30").toISOString() },
      { ...weekly, seenAt: new Date("2026-12-16T11:30").toISOString() },
    ]);

    // Another AI's plan never shows these.
    expect((await usageSummary(new Date("2026-12-16T12:00"), "antigravity")).limits).toEqual([]);
    expect((await usageSummary(new Date("2026-12-16T12:00"), "claude-code")).limits).toHaveLength(2);
  });

  it("adds up only the chosen AI's runs, so one AI's spending never shows as another's", async () => {
    await addUsage(run("2026-12-16T09:00", 1));
    await addUsage(run("2026-12-16T10:00", 0.25, { adapter: "codex", usdExact: false }));
    const now = new Date("2026-12-16T12:00");
    expect((await usageSummary(now, "codex")).today).toMatchObject({ runs: 1, usd: 0.25, estimated: 1 });
    expect((await usageSummary(now, "claude-code")).today).toMatchObject({ runs: 1, usd: 1, estimated: 0 });
    expect((await usageSummary(now)).today).toMatchObject({ runs: 2, usd: 1.25 });
    // The same numbers as the Usage page kept to that provider.
    expect((await usageReport({ provider: "codex" }, now)).total).toEqual((await usageSummary(now, "codex")).month);
  });

  it("skips only the line a crash cut short, and counts nothing before the first run", async () => {
    expect((await usageSummary()).month).toEqual({ runs: 0, usd: 0, tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, estimated: 0, unpriced: 0 });
    await addUsage(run("2026-12-16T09:00", 0.3));
    await appendFile(usagePath(), '{"format":1,"at":"2026-12-16T10:');

    const summary = await usageSummary(new Date("2026-12-16T12:00"));
    expect(summary.today.runs).toBe(1);
    expect(summary.limits).toEqual([]);

    // The next run stands on a line of its own.
    await addUsage(run("2026-12-16T11:00", 0.2));
    expect((await usageSummary(new Date("2026-12-16T12:00"))).recent.map(({ usd }) => usd)).toEqual([0.2, 0.3]);
  });

  describe("the Usage page", () => {
    // Wednesday 16 December 2026, in the afternoon.
    const now = new Date("2026-12-16T15:00");

    it("adds up the last 30 days by day, today last, and leaves out older runs", async () => {
      await addUsage(run("2026-11-16T10:00", 4)); // 31 days ago
      await addUsage(run("2026-11-17T00:00", 1)); // the first day of the 30
      await addUsage(run("2026-12-16T09:00", 0.5));
      await addUsage(run("2026-12-16T10:00", 0.25));

      const report = await usageReport({ range: "30d" }, now);
      expect(report.buckets).toHaveLength(30);
      expect(report.buckets[0]).toEqual({ start: "2026-11-17", runs: 1, usd: 1, usdExact: true, unpriced: 0, tokens: 2710 });
      expect(report.buckets.at(-1)).toEqual({ start: "2026-12-16", runs: 2, usd: 0.75, usdExact: true, unpriced: 0, tokens: 5420 });
      expect([report.total.runs, report.total.usd, report.seconds]).toEqual([3, 1.75, 180]);
    });

    it("adds up 7 days by day, and 12 months by month", async () => {
      await addUsage(run("2026-01-05T10:00", 2));
      await addUsage(run("2026-12-10T10:00", 1));
      await addUsage(run("2026-12-16T10:00", 0.5));

      const week = await usageReport({ range: "7d" }, now);
      expect(week.buckets.map((day) => day.start)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]);
      expect(week.total.usd).toBe(1.5);
      const year = await usageReport({ range: "12m" }, now);
      expect(year.buckets.map((month) => month.start)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"]);
      expect(year.buckets.map((month) => month.usd)).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1.5]);
    });

    it("keeps one provider, workspace, model or end, but splits by every provider", async () => {
      await addUsage(run("2026-12-16T09:00", 1, { adapter: "api-key" }));
      await addUsage(run("2026-12-16T10:00", 0.5, { model: "claude-sonnet-5-5", ended: "failed" }));
      await addUsage(run("2026-12-16T11:00", 0.25, { workspace: { id: "w2", name: "Cell B" } }));

      const plan = await usageReport({ provider: "claude-code" }, now);
      expect(plan.runs.map((line) => line.usd)).toEqual([0.25, 0.5]);
      expect(plan.byProvider.map(({ provider, total }) => [provider, total.usd])).toEqual([["api-key", 1], ["claude-code", 0.75]]);
      expect((await usageReport({ workspace: "w2" }, now)).total.usd).toBe(0.25);
      expect((await usageReport({ model: "claude-sonnet-5-5" }, now)).count).toBe(1);
      expect((await usageReport({ ended: "failed" }, now)).runs[0].model).toBe("claude-sonnet-5-5");
      expect(plan.choices).toEqual({ providers: ["api-key", "claude-code"], workspaces: [{ id: "w2", name: "Cell B" }, { id: "w1", name: "Line A" }], models: ["claude-opus-5-5", "claude-sonnet-5-5"] });
    });

    it("counts the workspaces of the runs it keeps, though you can still pick any of them", async () => {
      await addUsage(run("2026-12-16T09:00", 1));
      await addUsage(run("2026-12-16T10:00", 0.5, { ended: "failed" }));
      await addUsage(run("2026-12-16T11:00", 0.25, { workspace: { id: "w2", name: "Cell B" } }));

      expect((await usageReport({}, now)).workspaces).toBe(2);
      expect((await usageReport({ ended: "failed" }, now)).workspaces).toBe(1);
      const cell = await usageReport({ workspace: "w2" }, now);
      expect([cell.workspaces, cell.choices.workspaces.length]).toEqual([1, 2]);
      expect((await usageReport({ provider: "codex" }, now)).workspaces).toBe(0);
    });

    it("counts the runs whose cost is estimated or unknown, and leaves an unknown cost out of the sum", async () => {
      await addUsage(run("2026-12-16T09:00", 1));
      await addUsage(run("2026-12-16T10:00", 0.5, { adapter: "codex", model: "gpt-6.2-sol", usdExact: false }));
      await addUsage(run("2026-12-16T11:00", 0, { adapter: "opencode", model: "my/model", usdExact: false, unpriced: true }));

      const report = await usageReport({}, now);
      expect(report.total).toMatchObject({ runs: 3, usd: 1.5, estimated: 1, unpriced: 1 });
      expect(report.total.tokens.in).toBe(30);
      expect(report.buckets.at(-1)).toMatchObject({ usd: 1.5, usdExact: false, unpriced: 1 });
      // A day of only unknown costs says so, so the chart never calls it "about $0.00".
      expect((await usageReport({ provider: "opencode" }, now)).buckets.at(-1)).toMatchObject({ runs: 1, usd: 0, unpriced: 1 });
      expect(report.byProvider.map(({ provider, total }) => [provider, total.estimated, total.unpriced])).toEqual([["claude-code", 0, 0], ["codex", 1, 0], ["opencode", 0, 1]]);
      expect((await usageReport({ provider: "claude-code" }, now)).buckets.at(-1)).toMatchObject({ usdExact: true });
    });

    it("lists the runs a page at a time, newest first, and keeps a page past the end on the last", async () => {
      for (let minute = 0; minute <= USAGE_PAGE; minute++) await addUsage(run(`2026-12-16T10:${String(minute).padStart(2, "0")}`, minute));

      const first = await usageReport({ page: 1 }, now);
      expect([first.count, first.pages, first.runs.length, first.runs[0].usd]).toEqual([USAGE_PAGE + 1, 2, USAGE_PAGE, USAGE_PAGE]);
      const past = await usageReport({ page: 9 }, now);
      expect([past.page, past.runs.map((line) => line.usd)]).toEqual([2, [0]]);
    });
  });

  describe("the model a run used", () => {
    const used = (input: number) => ({ in: input, out: 0, cacheRead: 0, cacheWrite: 0 });

    it("is the one chosen when the run used it, even beside a small helper model", () => {
      expect(usedModel("claude-opus-5-5", { "claude-opus-5-5": used(10), "claude-haiku-5-5": used(100) })).toBe("claude-opus-5-5");
    });

    it("is the one the run used most when it kept its own, or none was chosen", () => {
      expect(usedModel(undefined, { "": used(5), "gpt-6.2-sol": used(10) })).toBe("gpt-6.2-sol");
      expect(usedModel("gemini-4-neon", { "gemini-3.8-flash": used(10), "gemini-3.5-flash-lite": used(1) })).toBe("gemini-3.8-flash");
    });

    it("is the one chosen, or none, when the run told no tokens", () => {
      expect(usedModel("claude-opus-5-5", {})).toBe("claude-opus-5-5");
      expect(usedModel(undefined, { "gpt-6.2-sol": used(0) })).toBeUndefined();
    });
  });
});
