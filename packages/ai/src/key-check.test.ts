import { afterEach, describe, expect, it } from "vitest";
import { useFakeClaude } from "./claude/test-helpers.ts";
import { noteKeyThatWorked, saveKeyThatWorked, typedOrSaved } from "./key-check.ts";
import { deleteSecret, readSecret, saveApiKey, saveSecret } from "./keychain.ts";
import { deleteProviderKey } from "./registry.ts";
import { quietStatus } from "./status.ts";
import { passed, problem } from "./problems.ts";

// The real keychain, under a service name made for each test (`useFakeClaude`).
describe("a key typed for a program", () => {
  useFakeClaude();
  afterEach(() => deleteSecret("codex-api-key"));

  it("is never saved by the test question, and only once it answered it", async () => {
    const failed = problem("test-question", "key-rejected", "Not valid.", null);
    expect(noteKeyThatWorked("codex-api-key", "sk-typed", failed)).toBe(failed);
    expect(await saveKeyThatWorked("codex-api-key", "sk-typed", "test-question")).toMatchObject({ ok: false, problem: "failed" });
    expect(await readSecret("codex-api-key")).toBeNull();
    noteKeyThatWorked("codex-api-key", "sk-typed", passed("test-question", "Answered in 1.0 s"));
    expect(await readSecret("codex-api-key")).toBeNull();
    const kept = await saveKeyThatWorked("codex-api-key", "sk-typed", "test-question");
    expect(kept).toEqual(passed("test-question", "Key saved in your keychain"));
    expect(JSON.stringify(kept)).not.toContain("sk-typed");
    expect(await readSecret("codex-api-key")).toBe("sk-typed");
  });

  it("saves the key the screen chose, even when an older one answered after it", async () => {
    noteKeyThatWorked("codex-api-key", "sk-newer", passed("test-question", "Answered in 1.0 s"));
    noteKeyThatWorked("codex-api-key", "sk-older", passed("test-question", "Answered in 9.0 s"));
    expect(await saveKeyThatWorked("codex-api-key", "sk-newer", "test-question")).toMatchObject({ ok: true });
    expect(await readSecret("codex-api-key")).toBe("sk-newer");
  });

  it("is used before the saved one, which is used when none is typed", async () => {
    expect(await typedOrSaved("codex-api-key", undefined)).toBeUndefined();
    await saveSecret("codex-api-key", "sk-saved");
    expect(await typedOrSaved("codex-api-key", undefined)).toBe("sk-saved");
    expect(await typedOrSaved("codex-api-key", "sk-typed")).toBe("sk-typed");
    expect(await typedOrSaved(undefined, undefined)).toBeUndefined();
  });

  it("is looked for again once Remove key deleted it, not taken from the status kept before", async () => {
    await saveApiKey("sk-ant-saved");
    expect(await quietStatus({ kind: "api-key" })).toMatchObject({ state: "ready" });
    await deleteProviderKey("api-key");
    expect(await quietStatus({ kind: "api-key" })).toMatchObject({ state: "problem", check: { problem: "keychain" } });
  });
});
