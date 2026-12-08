import { readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { cleanEnvironment } from "./environment.ts";
import { isFile } from "./is-file.ts";
import { runProgram } from "@kinemate/programs";
import { resolveWindowsLauncher } from "./windows-launcher.ts";

/** The parts of a computer the search looks at. Tests pass a pretend one. */
export type Computer = {
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  home: string;
  /** The folders your terminal searches for programs. */
  loginShellPath: () => Promise<string[]>;
};

function thisComputer(): Computer {
  return { platform: process.platform, env: process.env, home: os.homedir(), loginShellPath: () => loginShellPath(process.env) };
}

/**
 * Finds your own Claude Code, or gives null when it isn't installed. The order:
 * `KINEMATE_CLAUDE_PATH` (for tests), the helper's search path, your terminal's search path,
 * then the folders that Claude Code's installers use.
 */
export async function findClaudeCode(computer: Computer = thisComputer()): Promise<string | null> {
  const { env, platform } = computer;
  if (env.KINEMATE_CLAUDE_PATH) return usableProgram(env.KINEMATE_CLAUDE_PATH);

  const names = platform === "win32" ? ["claude.exe", "claude.cmd"] : ["claude"];
  const searches = [
    async () => (env.PATH ?? "").split(platform === "win32" ? ";" : ":"),
    computer.loginShellPath,
    () => installFolders(computer),
  ];
  for (const folders of searches) {
    for (const folder of await folders()) {
      if (!folder) continue;
      for (const name of names) {
        const program = await usableProgram(path.join(folder, name));
        if (program) return program;
      }
    }
  }
  return null;
}

/** Your Claude Code and its version, or null when it can't be found or won't start. */
export async function claudeCodeVersion(): Promise<{ program: string; version: string } | null> {
  const program = await findClaudeCode();
  if (!program) return null;
  const env = cleanEnvironment("claude-code", undefined);
  const output = await runProgram(program, ["--version"], { env, timeoutMs: 10_000 }).catch(() => null);
  // It prints "2.1.337 (Claude Code)".
  const version = output?.code === 0 ? output.stdout.trim().split(/\s+/)[0] : undefined;
  return version ? { program, version } : null;
}

/** The program to start for this file, or null. A Windows launcher gives the program it points at. */
async function usableProgram(file: string): Promise<string | null> {
  if (!(await isFile(file))) return null;
  return /\.cmd$/i.test(file) ? resolveWindowsLauncher(file) : file;
}

/** The folders where Claude Code's installers, npm, pnpm and Homebrew put it. */
async function installFolders({ platform, env, home }: Computer): Promise<string[]> {
  if (platform !== "win32") {
    return [
      path.join(home, ".local", "bin"),
      path.join(home, ".claude", "local"),
      "/opt/homebrew/bin",
      "/usr/local/bin",
      path.join(home, ".npm-global", "bin"),
      env.PNPM_HOME ?? "",
      path.join(home, "Library", "pnpm"),
      path.join(home, ".local", "share", "pnpm"),
      path.join(home, ".bun", "bin"),
    ];
  }
  const profile = env.USERPROFILE ?? home;
  const appData = env.APPDATA ?? path.join(profile, "AppData", "Roaming");
  const localAppData = env.LOCALAPPDATA ?? path.join(profile, "AppData", "Local");
  const winget = path.join(localAppData, "Microsoft", "WinGet");
  return [
    path.join(profile, ".local", "bin"),
    path.join(appData, "npm"),
    env.PNPM_HOME ?? "",
    path.join(localAppData, "pnpm"),
    path.join(winget, "Links"),
    ...(await wingetPackageFolders(path.join(winget, "Packages"))),
  ];
}

/** WinGet keeps each install in its own folder, such as `Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe`. */
async function wingetPackageFolders(packages: string): Promise<string[]> {
  const names = await readdir(packages).catch(() => []);
  return names.filter((name) => name.startsWith("Anthropic.ClaudeCode")).map((name) => path.join(packages, name));
}

const START = "__KINEMATE_PATH_START__";
const END = "__KINEMATE_PATH_END__";
let askedLoginShell: Promise<string[]> | undefined;

/**
 * A helper started from a browser or the Dock may not have your terminal's search path. This
 * asks your login shell once, with a 5 s limit, and keeps the answer until the helper restarts.
 * Windows has no login shell, so it gives nothing there.
 */
export function loginShellPath(env: NodeJS.ProcessEnv): Promise<string[]> {
  askedLoginShell ??= askLoginShell(env);
  return askedLoginShell;
}

async function askLoginShell(env: NodeJS.ProcessEnv): Promise<string[]> {
  if (process.platform === "win32" || !env.SHELL) return [];
  // The markers are separate words, so no shell can read them as part of the name PATH.
  const command = `printf '%s%s%s' ${START} "$PATH" ${END}`;
  const output = await runProgram(env.SHELL, ["-ilc", command], { env, timeoutMs: 5000 }).catch(() => null);
  const found = output?.stdout.match(new RegExp(`${START}(.*)${END}`, "s"));
  return found ? found[1].split(":") : [];
}
