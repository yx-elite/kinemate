import { readdir } from "node:fs/promises";
import path from "node:path";
import { cleanEnvironment } from "./environment.ts";
import { isFile, runProgram } from "@kinemate/programs";
import { commonFolders, type Computer, searchFolders, thisComputer } from "../search.ts";
import { resolveWindowsLauncher } from "../windows-launcher.ts";

export { type Computer, loginShellPath } from "../search.ts";

/**
 * Finds your own Claude Code, or gives null when it isn't installed. The order:
 * `KINEMATE_CLAUDE_PATH` (for tests), the helper's search path, your terminal's search path,
 * then the folders that Claude Code's installers use.
 */
export async function findClaudeCode(computer: Computer = thisComputer()): Promise<string | null> {
  const { env, platform } = computer;
  if (env.KINEMATE_CLAUDE_PATH) return usableProgram(env.KINEMATE_CLAUDE_PATH);
  const names = platform === "win32" ? ["claude.exe", "claude.cmd"] : ["claude"];
  return searchFolders(computer, names, () => installFolders(computer), usableProgram);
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

/** The folders where Claude Code's own installers put it, then npm, pnpm and Homebrew. */
async function installFolders(computer: Computer): Promise<string[]> {
  const { platform, env, home } = computer;
  if (platform !== "win32") return [path.join(home, ".claude", "local"), ...commonFolders(computer)];
  const localAppData = env.LOCALAPPDATA ?? path.join(env.USERPROFILE ?? home, "AppData", "Local");
  const winget = path.join(localAppData, "Microsoft", "WinGet");
  return [...commonFolders(computer), path.join(winget, "Links"), ...(await wingetPackageFolders(path.join(winget, "Packages")))];
}

/** WinGet keeps each install in its own folder, such as `Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe`. */
async function wingetPackageFolders(packages: string): Promise<string[]> {
  const names = await readdir(packages).catch(() => []);
  return names.filter((name) => name.startsWith("Anthropic.ClaudeCode")).map((name) => path.join(packages, name));
}
