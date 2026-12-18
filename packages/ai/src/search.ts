import os from "node:os";
import path from "node:path";
import { runProgram } from "@kinemate/programs";

// Finding a program you installed, the same way for every provider: your search path, your
// terminal's, then the folders its installers use.

/** The parts of a computer the search looks at. Tests pass a pretend one. */
export type Computer = {
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  home: string;
  /** The folders your terminal searches for programs. */
  loginShellPath: () => Promise<string[]>;
};

export function thisComputer(): Computer {
  return { platform: process.platform, env: process.env, home: os.homedir(), loginShellPath: () => loginShellPath(process.env) };
}

/**
 * The first of `names` that `usable` takes, in the helper's search path, your terminal's search
 * path, then `installFolders`. Gives null when none is.
 */
export async function searchFolders(computer: Computer, names: readonly string[], installFolders: () => Promise<string[]> | string[], usable: (file: string) => Promise<string | null>): Promise<string | null> {
  const { env, platform } = computer;
  const searches = [async () => (env.PATH ?? "").split(platform === "win32" ? ";" : ":"), computer.loginShellPath, async () => installFolders()];
  for (const folders of searches) {
    for (const folder of await folders()) {
      if (!folder) continue;
      for (const name of names) {
        const program = await usable(path.join(folder, name));
        if (program) return program;
      }
    }
  }
  return null;
}

/** The folders that npm, pnpm, Homebrew and Bun put programs in, and your own `~/.local/bin`. */
export function commonFolders({ platform, env, home }: Pick<Computer, "platform" | "env" | "home">): string[] {
  if (platform === "win32") {
    const profile = env.USERPROFILE ?? home;
    const appData = env.APPDATA ?? path.join(profile, "AppData", "Roaming");
    const localAppData = env.LOCALAPPDATA ?? path.join(profile, "AppData", "Local");
    return [path.join(profile, ".local", "bin"), path.join(appData, "npm"), env.PNPM_HOME ?? "", path.join(localAppData, "pnpm")];
  }
  return [
    path.join(home, ".local", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    path.join(home, ".npm-global", "bin"),
    env.PNPM_HOME ?? "",
    path.join(home, "Library", "pnpm"),
    path.join(home, ".local", "share", "pnpm"),
    path.join(home, ".bun", "bin"),
  ];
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
