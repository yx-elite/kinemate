import { describe, expect, it } from "vitest";
import { planWindows, readPlan } from "./plan-usage.ts";
import { FAKE_CLAUDE, useFakeClaude } from "./test-helpers.ts";

describe("your Claude plan", () => {
  const fake = useFakeClaude();
  const now = new Date("2026-12-12T14:00:00.000Z");
  const seenAt = now.toISOString();

  it("is the plan's name, the account's email and every window of its limit, read from Claude Code", async () => {
    const plan = await readPlan(FAKE_CLAUDE, now);
    // The stand-in's 5-hour window resets in 3 hours, the weekly ones in 3 days, written with microseconds.
    const inHours = (at: string | null) => Math.round((new Date(at!).getTime() - Date.now()) / 3_600_000);
    expect(plan.limits.map(({ resetsAt }) => inHours(resetsAt))).toEqual([3, 72, 72]);
    expect(plan).toEqual({
      plan: "Claude Max",
      email: "engineer@example.com",
      limits: [
        { window: "five_hour", used: 0.042, resetsAt: expect.stringMatching(/Z$/), status: "allowed", seenAt },
        { window: "seven_day", used: 0.704, resetsAt: expect.stringMatching(/Z$/), status: "allowed", seenAt },
        { window: "seven_day:Fable", used: 1, resetsAt: expect.stringMatching(/Z$/), status: "rejected", seenAt },
      ],
      extraUsage: false,
    });
  });

  it("asks Claude Code nothing, sealed, and leaves no Claude Code running", async () => {
    await readPlan(FAKE_CLAUDE, now);
    const [start] = await fake.starts();
    expect(start.args).toEqual(expect.arrayContaining(["--tools=", "--setting-sources=", "--no-session-persistence"]));
    expect(() => process.kill(start.pid, 0)).toThrow();
  });

  it("reads the windows by name when the answer has no list, and leaves out what it can't read", () => {
    const window = (utilization: number | null) => ({ utilization, resets_at: null });
    expect(planWindows({ five_hour: window(12), seven_day: window(null), model_scoped: [{ display_name: "Opus", ...window(30) }] })).toEqual([
      { window: "five_hour", used: 0.12, resetsAt: null, status: "allowed" },
      { window: "seven_day:Opus", used: 0.3, resetsAt: null, status: "allowed" },
    ]);
    expect(planWindows({ limits: [{ kind: "monthly_all", percent: 85, resets_at: "not a time", severity: "warning" }] })).toEqual([
      { window: "monthly_all", used: 0.85, resetsAt: null, status: "allowed_warning" },
    ]);
    expect(planWindows(null)).toEqual([]);
  });
});
