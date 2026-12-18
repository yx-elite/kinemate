import { stat } from "node:fs/promises";
import { CheckResult, type ProblemKind } from "@kinemate/schema";
import { describe, expect, it, vi } from "vitest";
import { runCheck } from "../checks.ts";
import { askTestQuestion } from "./test-question.ts";
import { FAKE_CLAUDE, type FakeCase, useFakeClaude } from "./test-helpers.ts";

describe("reading Claude Code's answer to the test question", () => {
  const fake = useFakeClaude();

  const cases: [FakeCase, "claude-code" | "api-key", ProblemKind][] = [
    ["signed-out", "claude-code", "signed-out"],
    ["key-rejected", "api-key", "key-rejected"],
    ["usage-limit", "claude-code", "usage-limit"],
    ["billing", "api-key", "billing"],
    ["too-old", "claude-code", "too-old"],
  ];

  it("ticks when Claude Code answers, with the time and the cost", async () => {
    const result = CheckResult.parse(await runCheck("test-question", { mode: "claude-code" }));
    expect(result).toEqual({
      step: "test-question",
      ok: true,
      detail: expect.stringMatching(/^Answered in \d+\.\d s · US \$0\.0001$/),
    });
  });

  it.each(cases)("%s in %s mode gives %s", async (fakeCase, mode, problem) => {
    fake.answer(fakeCase);
    const step = mode === "claude-code" ? "test-question" : "key-works";
    const result = CheckResult.parse(await runCheck(step, { mode, apiKey: "sk-ant-test" }));
    expect(result).toMatchObject({ ok: false, problem });
  });

  it("says when the usage limit resets", async () => {
    const resetsAt = new Date();
    resetsAt.setHours(15, 0, 0, 0);
    vi.stubEnv("FAKE_CLAUDE_RESETS_AT", String(resetsAt.getTime() / 1000));
    fake.answer("usage-limit");
    const result = await runCheck("test-question", { mode: "claude-code" });
    const time = resetsAt.toLocaleString(undefined, { hour: "numeric", minute: "2-digit" });
    expect(result).toMatchObject({
      problem: "usage-limit",
      message: `You reached your Claude usage limit. It resets at ${time}.`,
    });
  });

  it("says which version is needed when Claude Code is too old", async () => {
    fake.answer("too-old");
    const result = await runCheck("test-question", { mode: "claude-code" });
    expect(result).toMatchObject({ message: "Update Claude Code to version 2.2.0 or newer.", fix: { command: "claude update" } });
  });

  it("stops a Claude Code that hangs after the time limit, and leaves no program running", async () => {
    fake.answer("hang");
    const outcome = await askTestQuestion(FAKE_CLAUDE, "claude-code", undefined, 1500);
    expect(outcome).toMatchObject({ ok: false, problem: "failed", message: "Claude Code didn't answer within 2 seconds." });
    const [start] = await fake.starts();
    await expect.poll(() => isRunning(start.pid), { timeout: 5000 }).toBe(false);
  });

  it("leaves no temporary folder behind, whether it answers, fails or hangs", async () => {
    await runCheck("test-question", { mode: "claude-code" });
    fake.answer("billing");
    await runCheck("test-question", { mode: "claude-code" });
    fake.answer("hang");
    await askTestQuestion(FAKE_CLAUDE, "claude-code", undefined, 1000);

    const starts = await fake.starts();
    expect(starts).toHaveLength(3);
    for (const { cwd } of starts) await expect(stat(cwd)).rejects.toThrow();
  });

  it("gives missing, with the install link, when Claude Code isn't there", async () => {
    vi.stubEnv("KINEMATE_CLAUDE_PATH", `${FAKE_CLAUDE}.gone`);
    for (const step of ["installed", "test-question"] as const) {
      expect(await runCheck(step, { mode: "claude-code" })).toMatchObject({
        problem: "missing",
        fix: { href: expect.stringMatching(/^https:/) },
      });
    }
  });
});

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
