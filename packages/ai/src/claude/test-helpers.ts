import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeEach, vi } from "vitest";
import { deleteApiKey } from "../keychain.ts";
import { FAKE_CLAUDE } from "../testing/index.ts";

export { FAKE_CLAUDE, PYTHON, REPO } from "../testing/index.ts";

const FAKE_BROWSER = fileURLToPath(new URL("../../test/fake-browser.mjs", import.meta.url));

export type FakeCase = "ok" | "signed-out" | "sign-in-fails" | "sign-out-fails" | "key-rejected" | "usage-limit" | "billing" | "too-old" | "hang";

/** One step the stand-in plays in a run (see fake-claude-run.mjs). */
export type ScriptStep = {
  say?: string;
  call?: string;
  web?: string;
  fails?: string;
  args?: object;
  permission?: string;
  input?: object;
  limit?: object;
  hang?: true;
  crash?: string;
};

/** What the stand-in plays in a run: its steps, how the turn ends, and whether it never answers at all. */
export type Script = { steps: ScriptStep[]; end?: string; error?: string; hangAtStart?: boolean };

/**
 * Makes the stand-in play `script` in the run folder `folder`, against the real tool box. It keeps
 * its sessions in `sessions`, never in your own Claude Code folder: by default a folder inside the
 * run folder.
 */
export async function playScript(folder: string, script: Script, sessions = path.join(folder, "sessions")): Promise<void> {
  await mkdir(sessions, { recursive: true });
  vi.stubEnv("FAKE_CLAUDE_SESSIONS", sessions);
  const file = path.join(folder, "script.json");
  await writeFile(file, JSON.stringify(script));
  vi.stubEnv("FAKE_CLAUDE_SCRIPT", file);
  vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", path.join(folder, "run.jsonl"));
}

/** One start of the fake Claude Code, as it wrote it down. */
export type FakeStart = { args: string[]; env: Record<string, string>; cwd: string; pid: number; script: string };

const scratch: string[] = [];
afterAll(() => Promise.all(scratch.map((folder) => rm(folder, { recursive: true, force: true }))));

/** A new empty folder for one test file. It is deleted when the file is done. */
export async function scratchFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "km-ai-"));
  scratch.push(folder);
  return folder;
}

/**
 * Before each test, points Kinemate at the fake Claude Code and gives it its own keychain entry.
 * `fake.answer(...)` picks what the fake says, and `fake.starts()` reads back each start.
 * `fake.finishSignIn()` acts as the person who finished signing in in the browser, and
 * `fake.browserOpened()` reads back each page the fake browser was asked to open.
 */
export function useFakeClaude() {
  let folder = "";
  const record = () => path.join(folder, "starts.jsonl");
  const browserRecord = () => path.join(folder, "browser.txt");
  beforeEach(async () => {
    folder = await scratchFolder();
    vi.stubEnv("KINEMATE_CLAUDE_PATH", FAKE_CLAUDE);
    vi.stubEnv("FAKE_CLAUDE_RECORD", record());
    vi.stubEnv("FAKE_CLAUDE_SIGNED_IN", path.join(folder, "signed-in"));
    vi.stubEnv("BROWSER", FAKE_BROWSER);
    vi.stubEnv("FAKE_BROWSER_RECORD", browserRecord());
    vi.stubEnv("FAKE_CLAUDE_CASE", "ok");
    vi.stubEnv("KINEMATE_KEYCHAIN_SERVICE", `Kinemate tests ${randomUUID()}`);
  });
  afterEach(async () => {
    await deleteApiKey();
    vi.unstubAllEnvs();
  });
  return {
    answer(fakeCase: FakeCase) {
      vi.stubEnv("FAKE_CLAUDE_CASE", fakeCase);
    },
    async starts(): Promise<FakeStart[]> {
      return (await lines(record())).map((line) => JSON.parse(line) as FakeStart);
    },
    finishSignIn: () => put(path.join(folder, "signed-in"), "in"),
    browserOpened: () => lines(browserRecord()),
  };
}

async function lines(file: string): Promise<string[]> {
  const text = await readFile(file, "utf8").catch(() => "");
  return text.split("\n").filter(Boolean);
}

/** As if Kinemate was started from a Claude Code terminal, with an API key and sign-ins in your shell. */
export function plantLeftovers() {
  vi.stubEnv("CLAUDECODE", "1");
  vi.stubEnv("CLAUDE_CODE_ENTRYPOINT", "cli");
  vi.stubEnv("CLAUDE_CODE_SESSION_ID", "leftover-session");
  vi.stubEnv("CLAUDE_CODE_MESSAGING_TOKEN", "leftover-token");
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-from-your-shell");
  vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "token-from-your-shell");
  vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN", "oauth-from-your-shell");
}

/**
 * Installs the fake Claude Code the way npm or pnpm does on Windows: the program at `target`
 * inside a new folder, and a `claude.cmd` launcher next to it that Kinemate is pointed at.
 * Gives the program's path.
 */
export async function installBehindLauncher(launcher: (target: string) => string, target: string): Promise<string> {
  const folder = await scratchFolder();
  const program = await put(path.join(folder, target), await readFile(FAKE_CLAUDE, "utf8"));
  await put(path.join(path.dirname(program), "package.json"), JSON.stringify({ type: "module" }));
  vi.stubEnv("KINEMATE_CLAUDE_PATH", await put(path.join(folder, "claude.cmd"), launcher(target.split(path.sep).join("\\"))));
  return program;
}

/** Where npm and pnpm put Claude Code's program behind a Windows launcher. */
export const LAUNCHERS = [
  ["npm", npmLauncher, path.join("node_modules", "@anthropic-ai", "claude-code", "cli.js")],
  ["pnpm", pnpmLauncher, path.join("global", "5", "node_modules", "@anthropic-ai", "claude-code", "cli.js")],
] as const;

/** Writes a file, making its folders first. */
export async function put(file: string, text = ""): Promise<string> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  return file;
}

/** The launcher npm writes into its global folder. */
export function npmLauncher(target: string): string {
  return [
    "@ECHO off",
    "GOTO start",
    ":find_dp0",
    "SET dp0=%~dp0",
    "EXIT /b",
    ":start",
    "SETLOCAL",
    "CALL :find_dp0",
    `IF EXIST "%dp0%\\node.exe" (`,
    `  SET "_prog=%dp0%\\node.exe"`,
    ") ELSE (",
    `  SET "_prog=node"`,
    ")",
    `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\${target}" %*`,
  ].join("\r\n");
}

/** The launcher pnpm writes into its global folder. */
export function pnpmLauncher(target: string): string {
  return [
    "@SETLOCAL",
    `@IF EXIST "%~dp0\\node.exe" (`,
    `  "%~dp0\\node.exe"  "%~dp0\\${target}" %*`,
    ") ELSE (",
    "  @SET PATHEXT=%PATHEXT:;.JS;=;%",
    `  node  "%~dp0\\${target}" %*`,
    ")",
  ].join("\r\n");
}
