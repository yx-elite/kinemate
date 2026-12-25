import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runCheck } from "../checks.ts";
import { saveApiKey } from "../keychain.ts";
import { forgetQuietStatus, providerEntry, quietStatus } from "../status.ts";
import { put, scratchFolder, useFakeClaude } from "./test-helpers.ts";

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

  it("lists a way you didn't choose too, with whether its key is saved, and never the key", async () => {
    forgetQuietStatus();
    expect(await providerEntry("claude-code")).toEqual({ kind: "claude-code", status: expect.objectContaining({ state: "ready", version: "2.1.337" }), takesKey: true, keySaved: false });
    expect(await providerEntry("api-key")).toMatchObject({ kind: "api-key", status: { state: "problem" }, takesKey: true, keySaved: false });

    await saveApiKey("sk-ant-saved");
    forgetQuietStatus();
    const entry = await providerEntry("api-key");
    expect(entry).toMatchObject({ status: { state: "ready" }, takesKey: true, keySaved: true });
    expect(JSON.stringify(entry)).not.toContain("sk-ant-saved");
    // With your sign-in, Claude Code's own row knows the key is saved too, so Settings can show it.
    expect(await providerEntry("claude-code")).toMatchObject({ kind: "claude-code", keySaved: true });
  });

  it("says where Claude Code runs, and what sends it there", async () => {
    const folder = await scratchFolder();
    vi.stubEnv("CLAUDE_CONFIG_DIR", folder);
    const runsOn = async () => {
      forgetQuietStatus();
      const status = await quietStatus({ kind: "claude-code" });
      return status.state === "ready" ? status.runsOn : status;
    };
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://shell.example");
    // Without its token the address isn't followed: Claude Code runs on Anthropic's own service, and the page says why.
    expect(await runsOn()).toBe("Doesn't run on shell.example: its key is missing");
    expect(await runCheck("test-question", { mode: "claude-code" })).toMatchObject({ ok: true, detail: expect.not.stringContaining("shell.example") });
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "shell-token");
    expect(await runsOn()).toBe("Runs on shell.example (from an environment variable)");
    expect(await runCheck("test-question", { mode: "claude-code" })).toMatchObject({ ok: true, detail: expect.stringContaining("Runs on shell.example (from an environment variable)") });
    await put(path.join(folder, "settings.json"), JSON.stringify({ env: { ANTHROPIC_BASE_URL: "https://settings.example", ANTHROPIC_AUTH_TOKEN: "settings-token" } }));
    expect(await runsOn()).toBe("Runs on settings.example (from your Claude Code settings)");
    // The token in the shell is for the other address, so the one in the settings has none.
    await put(path.join(folder, "settings.json"), JSON.stringify({ env: { ANTHROPIC_BASE_URL: "https://settings.example" } }));
    expect(await runsOn()).toBe("Doesn't run on settings.example: its key is missing");
  });

  it("says a program that isn't on this computer is missing, each by itself", async () => {
    vi.stubEnv("KINEMATE_CODEX_PATH", "/nowhere/codex");
    forgetQuietStatus();
    expect(await providerEntry("codex")).toMatchObject({ kind: "codex", status: { state: "problem", check: { step: "signed-in", problem: "missing" } }, takesKey: true, keySaved: false });
    expect(await providerEntry("claude-code")).toMatchObject({ status: { state: "ready" } });
  });
});
