import { describe, expect, it, vi } from "vitest";
import { runCheck } from "./checks.ts";
import { typedOrSaved } from "./key-check.ts";
import { KeychainError, readApiKey, saveApiKey } from "./keychain.ts";
import { forgetQuietStatus, providerEntry, quietStatus } from "./status.ts";
import { FAKE_CLAUDE } from "./claude/test-helpers.ts";

// A keychain that refuses everything, as a locked or broken one does.
vi.mock("@napi-rs/keyring", () => ({
  AsyncEntry: class {
    async setSecret() {
      throw new Error("locked");
    }
    async getSecret() {
      throw new Error("locked");
    }
    async deleteCredential() {
      throw new Error("locked");
    }
  },
}));

describe("a keychain that fails", () => {
  it("is a keychain problem, never 'no key saved'", async () => {
    await expect(readApiKey()).rejects.toBeInstanceOf(KeychainError);
    await expect(saveApiKey("sk-ant-x")).rejects.toBeInstanceOf(KeychainError);
  });

  it("shows as a keychain problem in the quiet status", async () => {
    vi.stubEnv("KINEMATE_CLAUDE_PATH", FAKE_CLAUDE);
    const status = await quietStatus({ kind: "api-key" });
    expect(status).toMatchObject({ state: "problem", check: { problem: "keychain" } });
  });

  it("never passes for 'no key saved' when a program could fall back to its own sign-in", async () => {
    await expect(typedOrSaved("codex-api-key", undefined)).rejects.toBeInstanceOf(KeychainError);
    // A key typed on the screen needs no keychain.
    expect(await typedOrSaved("codex-api-key", "sk-typed")).toBe("sk-typed");
    expect(await runCheck("signed-in", { mode: "codex" })).toMatchObject({ ok: false, problem: "keychain" });
    expect(await quietStatus({ kind: "codex" })).toMatchObject({ state: "problem", check: { step: "signed-in", problem: "keychain" } });
  });

  it("shows a key that can't be read as a keychain problem in Settings, even beside a ready sign-in", async () => {
    vi.stubEnv("KINEMATE_CLAUDE_PATH", FAKE_CLAUDE);
    forgetQuietStatus();
    expect(await quietStatus({ kind: "claude-code" })).toMatchObject({ state: "ready" });
    expect(await providerEntry("claude-code")).toMatchObject({ status: { state: "problem", check: { problem: "keychain" } }, keySaved: false });
  });
});
