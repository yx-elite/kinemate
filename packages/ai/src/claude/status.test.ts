import { describe, expect, it } from "vitest";
import { runCheck } from "../checks.ts";
import { saveApiKey } from "../keychain.ts";
import { forgetQuietStatus, quietStatus } from "../status.ts";
import { useFakeClaude } from "./test-helpers.ts";

describe("the quiet status", () => {
  const fake = useFakeClaude();

  it("is not-chosen until you choose", async () => {
    expect(await quietStatus(null)).toEqual({ state: "not-chosen" });
  });

  it("is ready when Claude Code is installed and you are signed in, and never asks the AI", async () => {
    forgetQuietStatus();
    const status = await quietStatus({ kind: "claude-code" });
    expect(status).toEqual({ state: "ready", kind: "claude-code", version: "2.1.337", account: "fake.person@example.org" });
    for (const personal of ["Fake Machines Ltd", "7d1f0c3e", "max"]) expect(JSON.stringify(status)).not.toContain(personal);
    const asked = (await fake.starts()).map((start) => start.args.slice(0, 2).join(" "));
    expect(asked).toEqual(["--version", "auth status"]);
  });

  it("remembers its answer until a tick runs", async () => {
    forgetQuietStatus();
    await quietStatus({ kind: "claude-code" });
    fake.answer("signed-out");
    expect(await quietStatus({ kind: "claude-code" })).toMatchObject({ state: "ready" });

    await runCheck("signed-in", { mode: "claude-code" });
    expect(await quietStatus({ kind: "claude-code" })).toMatchObject({
      state: "problem",
      check: { step: "signed-in", problem: "signed-out" },
    });
  });

  it("in API key mode, is ready only while a key is saved", async () => {
    forgetQuietStatus();
    expect(await quietStatus({ kind: "api-key" })).toMatchObject({ state: "problem", check: { problem: "keychain" } });
    await saveApiKey("sk-ant-saved");
    forgetQuietStatus();
    expect(await quietStatus({ kind: "api-key" })).toMatchObject({ state: "ready", kind: "api-key" });
  });
});
