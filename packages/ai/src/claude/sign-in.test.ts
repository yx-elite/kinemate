import type { SignInState } from "@kinemate/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cancelSignIn, signInState, signOut, startSignIn } from "./sign-in.ts";
import { quietStatus } from "../status.ts";
import { installBehindLauncher, LAUNCHERS, plantLeftovers, useFakeClaude } from "./test-helpers.ts";

const SIGN_IN_PAGE = /^https:\/\/claude\.(ai|com)\/.*oauth\/authorize\?.*redirect_uri=http%3A%2F%2Flocalhost/;

/** Asks again and again, as a screen does, until the sign-in has ended. */
async function untilDone(): Promise<Extract<SignInState, { state: "done" }>> {
  for (;;) {
    const state = await signInState(5000);
    if (state.state === "done") return state;
  }
}

/** No API key and no Claude Code session setting, only the sign-in you set yourself. */
function expectCleaned(env: Record<string, string>) {
  expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
  expect(env.CLAUDECODE).toBeUndefined();
  expect(Object.keys(env).filter((name) => /^CLAUDE_CODE_/i.test(name))).toEqual(["CLAUDE_CODE_OAUTH_TOKEN"]);
}

/** True while the program with this process id still runs. */
function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("signing in with one click", () => {
  const fake = useFakeClaude();
  afterEach(() => cancelSignIn());

  /** Each `auth login` the fake recorded. Starting answers at once, so this waits for the first. */
  async function signInStarts() {
    const logins = async () => (await fake.starts()).filter((start) => start.args[0] === "auth" && start.args[1] === "login");
    await vi.waitFor(async () => expect(await logins()).not.toHaveLength(0));
    return logins();
  }

  it("runs Claude Code's own sign-in, which opens the browser at the sign-in page", async () => {
    fake.answer("signed-out");
    const started = await startSignIn();
    expect(started).toEqual({ state: "waiting" });

    const [start] = await signInStarts();
    expect(start.args).toEqual(["auth", "login", "--claudeai"]);
    // The browser starts on its own, so it may take a moment.
    await vi.waitFor(async () => expect(await fake.browserOpened()).toEqual([expect.stringMatching(SIGN_IN_PAGE)]));
  });

  it("ends signed in once you finish in the browser, and the AI button learns it at once", async () => {
    fake.answer("signed-out");
    expect(await quietStatus({ kind: "claude-code" })).toMatchObject({ state: "problem", check: { problem: "signed-out" } });
    await startSignIn();
    await fake.finishSignIn();

    expect(await untilDone()).toEqual({
      state: "done",
      ended: "signed-in",
      message: null,
      check: { step: "signed-in", ok: true, detail: "Claude subscription" },
    });
    expect(await quietStatus({ kind: "claude-code" })).toMatchObject({ state: "ready" });
  });

  it("runs only one sign-in at a time", async () => {
    fake.answer("signed-out");
    const [first, second] = await Promise.all([startSignIn(), startSignIn()]);
    const third = await startSignIn();
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(await signInStarts()).toHaveLength(1);
  });

  it("Cancel ends Claude Code and leaves nothing running", async () => {
    fake.answer("signed-out");
    await startSignIn();
    const [{ pid }] = await signInStarts();
    expect(running(pid)).toBe(true);

    expect(await cancelSignIn()).toMatchObject({ state: "done", ended: "cancelled", check: { ok: false, problem: "signed-out" } });
    expect(running(pid)).toBe(false);
  });

  it("stops waiting after the time limit, and ends Claude Code", async () => {
    fake.answer("signed-out");
    await startSignIn(300);
    const [{ pid }] = await signInStarts();

    expect(await untilDone()).toMatchObject({ ended: "timed-out", check: { ok: false } });
    expect(running(pid)).toBe(false);
  });

  it("shows Claude Code's own words when the sign-in fails", async () => {
    fake.answer("sign-in-fails");
    await startSignIn();
    expect(await untilDone()).toMatchObject({ ended: "failed", message: "Login failed: the sign-in was refused.", check: { ok: false } });
  });

  it("logs nothing that Claude Code prints", async () => {
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((name) => vi.spyOn(console, name));
    fake.answer("signed-out");
    await startSignIn();
    await fake.finishSignIn();
    await untilDone();
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });

  it("passes no API key and no Claude Code session setting", async () => {
    plantLeftovers();
    fake.answer("signed-out");
    await startSignIn();

    const [{ env }] = await signInStarts();
    expectCleaned(env);
  });

  it.each(LAUNCHERS)("signs in through a Windows %s launcher", async (_, launcher, target) => {
    const program = await installBehindLauncher(launcher, target);
    fake.answer("signed-out");
    expect(await startSignIn()).toEqual({ state: "waiting" });
    await fake.finishSignIn();

    expect(await untilDone()).toMatchObject({ ended: "signed-in", check: { ok: true } });
    expect((await signInStarts()).map((start) => start.script)).toEqual([program]);
  });
});

describe("signing out", () => {
  const fake = useFakeClaude();

  it("runs Claude Code's own sign-out, cleaned, and gives the signed-out tick everywhere", async () => {
    plantLeftovers();
    expect(await quietStatus({ kind: "claude-code" })).toMatchObject({ state: "ready" });
    expect(await signOut()).toMatchObject({ step: "signed-in", ok: false, problem: "signed-out", fix: { action: "sign-in" } });

    const logouts = (await fake.starts()).filter((start) => start.args.join(" ") === "auth logout");
    expect(logouts).toHaveLength(1);
    expectCleaned(logouts[0].env);
    expect(await quietStatus({ kind: "claude-code" })).toMatchObject({ state: "problem", check: { problem: "signed-out" } });
  });

  it("shows Claude Code's own words when signing out fails", async () => {
    fake.answer("sign-out-fails");
    expect(await signOut()).toMatchObject({ ok: false, problem: "failed", message: "Logout failed: the sign-out was refused." });
  });

  it("stops waiting after the time limit", async () => {
    fake.answer("hang");
    expect(await signOut(300)).toMatchObject({ ok: false, problem: "failed", message: expect.stringContaining("didn't sign out") });
  });
});
