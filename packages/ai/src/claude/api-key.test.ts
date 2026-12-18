import { CHECK_STEPS, type CheckResult } from "@kinemate/schema";
import { describe, expect, it, vi } from "vitest";
import { runCheck } from "../checks.ts";
import { readApiKey } from "../keychain.ts";
import { useFakeClaude } from "./test-helpers.ts";

const KEY = "sk-ant-api03-this-is-the-secret-part";

/** Runs the three API key ticks in order, as the screen does, and stops at the first problem. */
async function checkKey(apiKey: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const step of CHECK_STEPS["api-key"]) {
    const result = await runCheck(step, { mode: "api-key", apiKey });
    results.push(result);
    if (!result.ok) break;
  }
  return results;
}

describe("API key mode", () => {
  const fake = useFakeClaude();

  it("saves a key that works in the keychain, and reads it back", async () => {
    const results = await checkKey(KEY);
    expect(results.map((result) => result.ok)).toEqual([true, true, true]);
    expect(results[2]).toEqual({ step: "key-saved", ok: true, detail: "Saved in your keychain" });
    expect(await readApiKey()).toBe(KEY);
  });

  it("never saves a key that fails its test question", async () => {
    fake.answer("key-rejected");
    const results = await checkKey(KEY);
    expect(results.at(-1)).toMatchObject({ step: "key-works", problem: "key-rejected" });

    // Even when asked straight away, the key that failed is not saved.
    expect(await runCheck("key-saved", { mode: "api-key", apiKey: KEY })).toMatchObject({ ok: false });
    expect(await readApiKey()).toBeNull();
  });

  it("tests the saved key again when no key is typed", async () => {
    expect(await runCheck("key-works", { mode: "api-key" })).toMatchObject({ problem: "keychain", message: expect.stringContaining("No API key") });
    await checkKey(KEY);
    const again = [await runCheck("key-works", { mode: "api-key" }), await runCheck("key-saved", { mode: "api-key" })];
    expect(again.map((result) => result.ok)).toEqual([true, true]);
    const keys = (await fake.starts()).map((start) => start.env.ANTHROPIC_API_KEY).filter(Boolean);
    expect(keys).toEqual([KEY, KEY]);
  });

  it("refuses a key that doesn't start with sk-ant- without asking Claude Code", async () => {
    expect(await runCheck("key-works", { mode: "api-key", apiKey: "not-a-key" })).toMatchObject({ problem: "key-rejected" });
    expect(await fake.starts()).toEqual([]);
  });

  it("never puts the key's text in a result or the log", async () => {
    const logged: unknown[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void logged.push(...args));
    }
    const results = [...(await checkKey(KEY))];
    fake.answer("key-rejected");
    results.push(...(await checkKey("sk-ant-api03-another-secret-part")));
    vi.restoreAllMocks();

    const everything = JSON.stringify([results, logged.map(String)]);
    expect(everything).not.toContain("secret-part");
  });
});
