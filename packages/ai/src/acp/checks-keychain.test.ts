import { describe, expect, it, vi } from "vitest";
import { runCheck } from "../checks.ts";
import { KeychainError } from "../keychain.ts";
import { passed } from "../problems.ts";
import { acpCheck } from "./checks.ts";
import { GEMINI_CLI } from "./programs.ts";

// A keychain that refuses to save, as a locked one does, and a Gemini CLI that answers the test question.
vi.mock("@napi-rs/keyring", () => ({
  AsyncEntry: class {
    async setSecret() {
      throw new Error("locked");
    }
    async getSecret() {
      throw new Error("locked");
    }
  },
}));
vi.mock("./find-program.ts", async (actual) => ({ ...(await actual<object>()), acpProgramVersion: async () => ({ program: "gemini", version: "0.74.1" }) }));
vi.mock("./probe.ts", async (actual) => ({ ...(await actual<object>()), withProbe: async () => passed("test-question", "Answered in 1.0 s") }));

describe("a key that answered but couldn't be saved", () => {
  it("is a keychain problem, never a failed test question", async () => {
    await expect(acpCheck(GEMINI_CLI, "test-question", "a-typed-key")).rejects.toBeInstanceOf(KeychainError);
    expect(await runCheck("test-question", { mode: "gemini-cli", apiKey: "a-typed-key" })).toMatchObject({ ok: false, problem: "keychain" });
  });
});
