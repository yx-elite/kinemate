import { realpath, stat } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { runCheck } from "../checks.ts";
import { listModels } from "./models.ts";
import { readPlan } from "./plan-usage.ts";
import { cancelSignIn, signOut, startSignIn } from "./sign-in.ts";
import { claudeStatus } from "./status.ts";
import { FAKE_CLAUDE, installBehindLauncher, LAUNCHERS, plantLeftovers, scratchFolder, useFakeClaude } from "./test-helpers.ts";

/** The sealed settings, as the Agent SDK passes them to Claude Code. */
const SEALED_ARGS = [
  "--model=haiku",
  "--effort=low",
  "--thinking=disabled",
  "--max-turns=1",
  "--max-budget-usd=0.05",
  "--tools=",
  "--setting-sources=",
  "--strict-mcp-config",
  "--no-session-persistence",
  "--permission-prompt-tool=stdio",
];

/** The only `CLAUDE_CODE_` settings that may reach Claude Code: the ones the Agent SDK sets itself. */
const SET_BY_SDK = ["CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SDK_READS_SESSION_STATE"];

describe("the test question starts your own Claude Code, sealed", () => {
  const fake = useFakeClaude();

  async function onlyStart() {
    const starts = await fake.starts();
    expect(starts).toHaveLength(1);
    return starts[0];
  }

  it("runs the program at the path it found, with every sealed setting, in an empty folder it removes", async () => {
    plantLeftovers();
    const result = await runCheck("test-question", { mode: "claude-code" });
    expect(result).toMatchObject({ ok: true, step: "test-question" });

    const start = await onlyStart();
    expect(await realpath(start.script)).toBe(await realpath(FAKE_CLAUDE));
    expect(start.args).toEqual(expect.arrayContaining(SEALED_ARGS));
    expect(start.cwd).toMatch(/kinemate-test-question-/);
    await expect(stat(start.cwd)).rejects.toThrow();
  });

  it("passes no API key in Claude Code mode, even when your shell has one", async () => {
    plantLeftovers();
    await runCheck("test-question", { mode: "claude-code" });

    const { env } = await onlyStart();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
    expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBe("oauth-from-your-shell");
  });

  it("passes exactly the key being checked in API key mode, and no other sign-in", async () => {
    plantLeftovers();
    await runCheck("key-works", { mode: "api-key", apiKey: "sk-ant-the-key-you-typed" });

    const { env } = await onlyStart();
    expect(env.ANTHROPIC_API_KEY).toBe("sk-ant-the-key-you-typed");
    expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
    expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
  });

  it("lets no Claude Code session setting through", async () => {
    plantLeftovers();
    await runCheck("test-question", { mode: "claude-code" });

    const { env } = await onlyStart();
    expect(env.CLAUDECODE).toBeUndefined();
    const sessionNames = Object.keys(env).filter((name) => /^CLAUDE_CODE_/i.test(name) && name !== "CLAUDE_CODE_OAUTH_TOKEN");
    expect(sessionNames.sort()).toEqual(SET_BY_SDK);
    expect(env.CLAUDE_CODE_ENTRYPOINT).toBe("sdk-ts");
  });

  it.each(LAUNCHERS)("starts Claude Code through a Windows %s launcher", async (_, launcher, target) => {
    const program = await installBehindLauncher(launcher, target);

    expect(await runCheck("installed", { mode: "claude-code" })).toMatchObject({ ok: true, detail: "Claude Code 2.1.337" });
    expect(await runCheck("test-question", { mode: "claude-code" })).toMatchObject({ ok: true });
    const scripts = (await fake.starts()).map((start) => start.script);
    expect(scripts).toEqual([program, program]);
  });
});

describe("another address in your shell", () => {
  const fake = useFakeClaude();

  /** Starts Claude Code every way but a run, which has its own test, and gives the address and the token each start got. */
  async function everyStart() {
    // Never your own Claude Code settings.
    vi.stubEnv("CLAUDE_CONFIG_DIR", await scratchFolder());
    await claudeStatus("claude-code");
    await runCheck("test-question", { mode: "claude-code" });
    await listModels(FAKE_CLAUDE, "claude-code");
    await readPlan(FAKE_CLAUDE);
    await startSignIn();
    await vi.waitFor(async () => expect((await fake.starts()).some(({ args }) => args[1] === "login")).toBe(true));
    await cancelSignIn();
    await signOut();
    return (await fake.starts()).map(({ args, env }) => ({ start: args[0] === "auth" ? args[1] : args[0], address: env.ANTHROPIC_BASE_URL, token: env.ANTHROPIC_AUTH_TOKEN }));
  }

  it("never gets your own Claude sign-in: without its token no start of Claude Code gets it", async () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://gateway.example");
    // Never a token your own shell has.
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
    const starts = await everyStart();
    expect(starts.map(({ start }) => start)).toEqual(expect.arrayContaining(["--version", "status", "login", "logout"]));
    expect(starts.length).toBeGreaterThanOrEqual(7);
    for (const start of starts) expect(start).toMatchObject({ address: undefined, token: undefined });
  });

  it("goes with its token to every start of Claude Code", async () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://gateway.example");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "gw-token");
    for (const start of await everyStart()) expect(start).toMatchObject({ address: "https://gateway.example", token: "gw-token" });
  });
});
