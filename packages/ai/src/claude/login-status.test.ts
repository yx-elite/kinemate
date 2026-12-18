import { describe, expect, it } from "vitest";
import { runCheck } from "../checks.ts";
import { claudeLoginStatus } from "./login-status.ts";
import { FAKE_CLAUDE, useFakeClaude } from "./test-helpers.ts";

describe("asking Claude Code if you are signed in", () => {
  const fake = useFakeClaude();

  it("keeps only loggedIn, authMethod and the email. Your organisation and ids are dropped", async () => {
    const status = await claudeLoginStatus(FAKE_CLAUDE, process.env);
    expect(status).toEqual({ loggedIn: true, authMethod: "claude.ai", email: "fake.person@example.org" });

    const tick = await runCheck("signed-in", { mode: "claude-code" });
    expect(tick).toEqual({ step: "signed-in", ok: true, detail: "Claude subscription" });
    expect(JSON.stringify(tick)).not.toContain("fake.person@example.org");
    for (const personal of ["Fake Machines Ltd", "7d1f0c3e"]) expect(JSON.stringify([status, tick])).not.toContain(personal);
  });

  it("shows how to sign in when you are signed out", async () => {
    fake.answer("signed-out");
    expect(await runCheck("signed-in", { mode: "claude-code" })).toMatchObject({
      problem: "signed-out",
      fix: { command: "claude auth login" },
    });
  });

  it("reads the version for the installed tick", async () => {
    expect(await runCheck("installed", { mode: "claude-code" })).toEqual({
      step: "installed",
      ok: true,
      detail: "Claude Code 2.1.337",
    });
  });
});
