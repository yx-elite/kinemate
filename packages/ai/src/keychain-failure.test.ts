import { describe, expect, it, vi } from "vitest";
import { KeychainError, readApiKey, saveApiKey } from "./keychain.ts";
import { quietStatus } from "./status.ts";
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
});
