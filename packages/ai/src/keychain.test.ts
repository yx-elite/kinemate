import { describe, expect, it } from "vitest";
import { deleteApiKey, readApiKey, saveApiKey } from "./keychain.ts";
import { useFakeClaude } from "./test-helpers.ts";

// These use this computer's real keychain (Mac Keychain, Windows Credential Manager), under a
// service name made for each test, and remove what they saved.
describe("the keychain", () => {
  useFakeClaude();

  it("saves, reads and deletes a key", async () => {
    expect(await readApiKey()).toBeNull();
    await saveApiKey("sk-ant-keychain-test-é");
    expect(await readApiKey()).toBe("sk-ant-keychain-test-é");
    await saveApiKey("sk-ant-replaced");
    expect(await readApiKey()).toBe("sk-ant-replaced");
    await deleteApiKey();
    expect(await readApiKey()).toBeNull();
  });

  it("deleting a key that isn't there is fine", async () => {
    await expect(deleteApiKey()).resolves.toBeUndefined();
  });
});
