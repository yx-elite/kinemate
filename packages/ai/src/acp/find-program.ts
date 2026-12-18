import { isFile, runProgram } from "@kinemate/programs";
import { type Computer, searchFolders, thisComputer } from "../search.ts";
import { resolveWindowsLauncher } from "../windows-launcher.ts";
import type { AcpProgram } from "./programs.ts";

export type { Computer } from "../search.ts";

/** The variable that points Kinemate at a program by hand, such as `KINEMATE_ANTIGRAVITY_PATH`. Tests use it. */
export const pathVariable = (spec: AcpProgram) => `KINEMATE_${spec.kind.replace(/-/g, "_").toUpperCase()}_PATH`;

/** The endings Kinemate can start on Windows without a shell: programs, and launchers it reads (`usableProgram`). */
const STARTABLE = new Set([".com", ".exe", ".bat", ".cmd"]);

/**
 * The file names a command may have. On Windows each ending in PATHEXT that Kinemate can start, as a
 * terminal tries them, with `.com` and `.exe` first; elsewhere the bare name. Others, such as npm's
 * `.ps1` launcher, are left out: one found first would hide the launcher that works.
 */
export function fileNames(command: string, { platform, env }: Pick<Computer, "platform" | "env">): string[] {
  if (platform !== "win32") return [command];
  const endings = (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").map((ending) => ending.trim().toLowerCase()).filter((ending) => STARTABLE.has(ending));
  const ordered = [...new Set([".com", ".exe", ...endings])];
  return ordered.map((ending) => `${command}${ending}`);
}

/**
 * Finds the program `spec` names, or gives null when it isn't installed: its own variable (for
 * tests), the helper's search path, your terminal's search path, then the folders its installers
 * use. A Windows `.cmd` or `.bat` launcher, as npm installs one, gives the script behind it, which
 * runs with Node: a launcher can't start without a shell, and Kinemate never starts a shell.
 */
export function findAcpProgram(spec: AcpProgram, computer: Computer = thisComputer()): Promise<string | null> {
  return findCommand(spec.command, pathVariable(spec), spec.installFolders, computer);
}

/**
 * Finds `command` as `findAcpProgram` does, for any program: the variable `variable` first (for
 * tests), then the search paths and the folders `installFolders` gives. Null when it isn't installed.
 */
export async function findCommand(command: string, variable: string, installFolders: (computer: Computer) => string[], computer: Computer = thisComputer()): Promise<string | null> {
  const set = computer.env[variable];
  if (set) return usableProgram(set);
  return searchFolders(computer, fileNames(command, computer), () => installFolders(computer), usableProgram);
}

/** The program to start for this file, or null. A Windows launcher gives the program it points at. */
async function usableProgram(file: string): Promise<string | null> {
  if (!(await isFile(file))) return null;
  return /\.(cmd|bat)$/i.test(file) ? resolveWindowsLauncher(file, []) : file;
}

/** The first version number in `text`, such as "1.5.25" in "agy 1.5.25". */
export function versionIn(text: string): string | undefined {
  return /\d+\.\d+\.\d+/.exec(text)?.[0];
}

/** True when version `a` is older than version `b`. Both are "1.2.3". */
export function olderThan(a: string, b: string): boolean {
  const [x, y] = [a, b].map((version) => version.split(".").map(Number));
  for (let at = 0; at < 3; at++) {
    if ((x[at] ?? 0) !== (y[at] ?? 0)) return (x[at] ?? 0) < (y[at] ?? 0);
  }
  return false;
}

/** The program and its version, or null when it can't be found or won't say its version. */
export async function acpProgramVersion(spec: AcpProgram, computer?: Computer): Promise<{ program: string; version: string } | null> {
  const program = await findAcpProgram(spec, computer);
  return program ? programVersion(program, spec.versionArgs, { ...process.env, ...spec.env }) : null;
}

/** `program` and the version it prints with `args`, or null when it won't say one. */
export async function programVersion(program: string, args: readonly string[], env: NodeJS.ProcessEnv): Promise<{ program: string; version: string } | null> {
  const output = await runProgram(program, args, { env, timeoutMs: 10_000 }).catch(() => null);
  const version = output?.code === 0 ? versionIn(`${output.stdout}\n${output.stderr}`) : undefined;
  return version ? { program, version } : null;
}
