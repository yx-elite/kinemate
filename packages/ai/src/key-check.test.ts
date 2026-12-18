import { afterEach, describe, expect, it } from "vitest";
import { useFakeClaude } from "./claude/test-helpers.ts";
import { keepKeyThatWorked, typedOrSaved } from "./key-check.ts";
import { deleteSecret, readSecret, saveSecret } from "./keychain.ts";
import { passed, problem } from "./problems.ts";

// The real keychain, under a service name made for each test (`useFakeClaude`).
describe("a key typed for a program", () => {
  useFakeClaude();
  afterEach(() => deleteSecret("codex-api-key"));

  it("is saved only once it answered the test question, and never shows in the tick's words", async () => {
    const failed = problem("test-question", "key-rejected", "Not valid.", null);
    expect(await keepKeyThatWorked("codex-api-key", "sk-typed", failed)).toBe(failed);
    expect(await readSecret("codex-api-key")).toBeNull();
    const kept = await keepKeyThatWorked("codex-api-key", "sk-typed", passed("test-question", "Answered in 1.0 s"));
    expect(kept).toEqual(passed("test-question", "Answered in 1.0 s · Key saved in your keychain"));
    expect(JSON.stringify(kept)).not.toContain("sk-typed");
    expect(await readSecret("codex-api-key")).toBe("sk-typed");
  });

  it("is used before the saved one, which is used when none is typed", async () => {
    expect(await typedOrSaved("codex-api-key", undefined)).toBeUndefined();
    await saveSecret("codex-api-key", "sk-saved");
    expect(await typedOrSaved("codex-api-key", undefined)).toBe("sk-saved");
    expect(await typedOrSaved("codex-api-key", "sk-typed")).toBe("sk-typed");
    expect(await typedOrSaved(undefined, undefined)).toBeUndefined();
  });
});
