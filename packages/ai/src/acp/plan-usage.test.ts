import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { acpAdapter } from "./adapter.ts";
import { antigravityLimits, readAntigravityPlan, type RunUsage, usageArgs } from "./plan-usage.ts";

/** agy 1.5.25's answer to `agy usage --output-format json`, with sample numbers. */
const SAMPLE = readFileSync(new URL("../../test/acp/antigravity-1.5.25-usage.json", import.meta.url), "utf8");

const now = new Date("2026-12-18T07:00:00.000Z");
const seenAt = now.toISOString();

/** A stand-in for agy that says `version` and answers every other question with `usage`, and keeps what it was asked. */
function fakeAgy(version: string, usage: { code: number | null; stdout: string; timedOut?: boolean }) {
  const asked: string[][] = [];
  const run: RunUsage = async (_program, args) => {
    asked.push([...args]);
    if (args[0] === "--version") return { code: 0, stdout: `${version}\n`, stderr: "", timedOut: false };
    return { stderr: "", timedOut: false, ...usage };
  };
  return { asked, run };
}

describe("your Antigravity plan", () => {
  it("is every limit of every group of models, named by its group and window", () => {
    expect(antigravityLimits(SAMPLE, now)).toEqual([
      { window: "gemini-weekly", name: "Gemini Models · Weekly", used: 0.617, resetsAt: "2026-12-20T00:52:44.000Z", status: "allowed", seenAt },
      { window: "gemini-5h", name: "Gemini Models · 5-hour", used: 0.25, resetsAt: "2026-12-18T08:22:03.000Z", status: "allowed", seenAt },
      // A reset time of 1970 means nothing used the window yet: it has no reset time.
      { window: "3p-weekly", name: "Claude and GPT models · Weekly", used: 0, resetsAt: null, status: "allowed", seenAt },
      { window: "3p-5h", name: "Claude and GPT models · 5-hour", used: 0, resetsAt: null, status: "allowed", seenAt },
    ]);
  });

  it("is full when nothing is left, and names a window it doesn't know as agy does", () => {
    const answer = { status: "SUCCESS", command: { data: { groups: [{ name: "Gemini Models", buckets: [{ id: "gemini-day", window: "daily", remaining_fraction: 0, reset_time: "2026-12-19T00:00:00Z" }] }] } } };
    expect(antigravityLimits(JSON.stringify(answer), now)).toEqual([
      { window: "gemini-day", name: "Gemini Models · daily", used: 1, resetsAt: "2026-12-19T00:00:00.000Z", status: "rejected", seenAt },
    ]);
  });

  it("is null for an answer it can't read, never a crash", () => {
    const sample = JSON.parse(SAMPLE);
    const odd = [
      "",
      "Not signed in",
      "null",
      JSON.stringify({ ...sample, status: "ERROR" }),
      JSON.stringify({ status: "SUCCESS", command: { name: "usage" } }),
      JSON.stringify({ status: "SUCCESS", command: { data: { groups: [{ name: "Gemini Models", buckets: [{ id: "x", window: "5h", remaining_fraction: 1.5 }] }] } } }),
      JSON.stringify({ status: "SUCCESS", command: { data: { groups: [{ name: "Gemini Models", buckets: [{ id: "x", window: "5h", remaining_fraction: 0.5, reset_time: "soon" }] }] } } }),
    ];
    for (const output of odd) expect(antigravityLimits(output, now)).toBeNull();
  });

  it("asks agy 1.5.22 and newer with its usage command, and older ones with /usage", () => {
    expect(usageArgs("1.5.25")).toEqual(["usage", "--output-format", "json"]);
    expect(usageArgs("1.5.22")).toEqual(["usage", "--output-format", "json"]);
    expect(usageArgs("1.5.21")).toEqual(["-p", "/usage", "--output-format", "json", "--print-timeout", "20s"]);
  });

  it("reads the plan from agy, with no plan name and no account, as agy says neither", async () => {
    const agy = fakeAgy("1.5.25", { code: 0, stdout: SAMPLE });
    const plan = await readAntigravityPlan("agy", {}, now, agy.run);
    expect(plan).toEqual({ plan: null, limits: antigravityLimits(SAMPLE, now), extraUsage: null });
    expect(agy.asked).toEqual([["--version"], ["usage", "--output-format", "json"]]);
  });

  it("reads an older agy's plan through /usage", async () => {
    const agy = fakeAgy("1.5.20", { code: 0, stdout: SAMPLE });
    expect((await readAntigravityPlan("agy", {}, now, agy.run))?.limits).toHaveLength(4);
    expect(agy.asked[1]).toEqual(["-p", "/usage", "--output-format", "json", "--print-timeout", "20s"]);
  });

  it("is null on a Gemini API key, which has no plan, and asks agy nothing", async () => {
    const agy = fakeAgy("1.5.25", { code: 0, stdout: SAMPLE });
    expect(await readAntigravityPlan("agy", { GEMINI_API_KEY: "key" }, now, agy.run)).toBeNull();
    expect(agy.asked).toEqual([]);
  });

  it("is null when agy fails, runs out of time or can't start", async () => {
    expect(await readAntigravityPlan("agy", {}, now, fakeAgy("1.5.25", { code: 1, stdout: "" }).run)).toBeNull();
    expect(await readAntigravityPlan("agy", {}, now, fakeAgy("1.5.25", { code: null, stdout: "", timedOut: true }).run)).toBeNull();
    expect(await readAntigravityPlan("agy", {}, now, async () => Promise.reject(new Error("spawn agy ENOENT")))).toBeNull();
  });

  it("is offered by Antigravity only: Gemini CLI and OpenCode read no plan", () => {
    expect(acpAdapter("antigravity").capabilities.planLimit).toBe(true);
    expect(acpAdapter("antigravity").readPlan).toBeTypeOf("function");
    for (const kind of ["gemini-cli", "opencode"] as const) {
      expect(acpAdapter(kind).capabilities.planLimit).toBe(false);
      expect(acpAdapter(kind).readPlan).toBeUndefined();
    }
  });
});
