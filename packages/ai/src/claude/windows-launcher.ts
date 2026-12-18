import { readFile } from "node:fs/promises";
import path from "node:path";
import { isFile } from "@kinemate/programs";

/** Where npm puts Claude Code's real program, next to its launcher. Tried in this order. */
const NEXT_TO_LAUNCHER = [
  ["node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"],
  ["node_modules", "@anthropic-ai", "claude-code", "cli.js"],
];

/** The launcher's own folder, as npm (`%dp0%`) and pnpm (`%~dp0`) launchers write it. */
const LAUNCHER_FOLDER = /^(%~dp0|%dp0%)[\\/]?/i;
const PROGRAM = /\.(exe|[cm]?js)$/i;

/**
 * A `claude.cmd` launcher can't be started without a shell, so this finds the program it starts:
 * first in npm's usual place next to it, then by reading the paths written inside it.
 * Gives null when it points nowhere.
 */
export async function resolveWindowsLauncher(launcher: string): Promise<string | null> {
  const folder = path.dirname(launcher);
  for (const parts of NEXT_TO_LAUNCHER) {
    const program = path.join(folder, ...parts);
    if (await isFile(program)) return program;
  }

  const text = await readFile(launcher, "utf8").catch(() => "");
  for (const [, quoted] of text.matchAll(/"([^"]+)"/g)) {
    if (!LAUNCHER_FOLDER.test(quoted) || !PROGRAM.test(quoted) || /node\.exe$/i.test(quoted)) continue;
    const parts = quoted.replace(LAUNCHER_FOLDER, "").split(/[\\/]+/);
    const program = path.resolve(folder, ...parts);
    if (await isFile(program)) return program;
  }
  return null;
}
