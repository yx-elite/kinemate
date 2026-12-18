import { describe, expect, it } from "vitest";
import { codexLimits, codexPlan, planName } from "./plan-usage.ts";

const NOW = new Date("2026-12-18T09:00:00Z");
const at = (iso: string) => Date.parse(iso) / 1000;

describe("a ChatGPT plan's limits from Codex", () => {
  it("names the 5-hour and weekly windows as Kinemate names Claude's", () => {
    const limits = codexLimits({ limitId: "codex", primary: { usedPercent: 37.5, windowDurationMins: 300, resetsAt: at("2026-12-18T11:00:00Z") }, secondary: { usedPercent: 100, windowDurationMins: 10080, resetsAt: at("2026-12-21T00:00:00Z") } });
    expect(limits).toEqual([
      { window: "five_hour", used: 0.375, resetsAt: "2026-12-18T11:00:00.000Z", status: "allowed" },
      { window: "seven_day", used: 1, resetsAt: "2026-12-21T00:00:00.000Z", status: "rejected" },
    ]);
  });

  it("gives any other window its length, and a limit of one model the model's name", () => {
    expect(codexLimits({ limitId: "codex", primary: { usedPercent: 5, windowDurationMins: 120, resetsAt: null }, secondary: null })).toEqual([{ window: "codex_120m", name: "2-hour", used: 0.05, resetsAt: null, status: "allowed" }]);
    expect(codexLimits({ limitId: "codex_spark", limitName: "GPT-6.2-Spark", primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: null } })).toEqual([
      { window: "five_hour:GPT-6.2-Spark", name: "GPT-6.2-Spark · 5-hour", used: 0.1, resetsAt: null, status: "allowed" },
    ]);
  });

  it("reads the plan, its email and every limit from account/rateLimits/read, each once, by its key when it names no id", () => {
    const answer = {
      ordinaryUsageAllowed: true,
      rateLimits: { limitId: "codex", limitName: null, primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: at("2026-12-18T11:00:00Z") }, secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: null }, credits: null, planType: "plus" },
      rateLimitsByLimitId: {
        codex: { limitId: null, primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: null } },
        codex_spark: { limitName: "Spark", primary: { usedPercent: 3, windowDurationMins: 10080, resetsAt: null } },
      },
    };
    const plan = codexPlan(answer, "you@example.com", NOW);
    expect(plan?.plan).toBe("ChatGPT Plus");
    expect(plan?.email).toBe("you@example.com");
    expect(plan?.limits.map((limit) => limit.window)).toEqual(["five_hour", "seven_day", "seven_day:Spark"]);
    expect(plan?.limits.every((limit) => limit.seenAt === NOW.toISOString())).toBe(true);
  });

  it("gives nothing for an answer it can't read, and no plan's name for an unknown plan", () => {
    expect(codexPlan({ nothing: true }, undefined, NOW)).toBeNull();
    expect(planName("unknown")).toBeNull();
    expect(planName("self_serve_business_prolite")).toBe("ChatGPT self serve business prolite");
  });
});
