import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";

type ProgramOutput = { code: number | null; stdout: string; stderr: string; timedOut: boolean };

/** A `.js` file runs with this same Node. Anything else runs on its own. */
export function commandFor(program: string, args: readonly string[]): { file: string; args: string[] } {
  return /\.[cm]?js$/i.test(program) ? { file: process.execPath, args: [program, ...args] } : { file: program, args: [...args] };
}

/**
 * Starts a program without a shell, collects what it prints, and stops it after `timeoutMs`.
 * Rejects only when the program can't start at all, such as when the file is missing.
 */
export function runProgram(
  program: string,
  args: readonly string[],
  options: { env: Record<string, string | undefined>; timeoutMs: number },
): Promise<ProgramOutput> {
  const command = commandFor(program, args);
  return new Promise((resolve, reject) => {
    // A cast, because Next.js makes NODE_ENV a required name in every environment's type.
    const child = spawn(command.file, command.args, { env: options.env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    child.stdout.setEncoding("utf8").on("data", (text: string) => (stdout += text));
    child.stderr.setEncoding("utf8").on("data", (text: string) => (stderr += text));
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, options.timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

/** Ends the program if it still runs, and waits until it has. */
export async function stopped(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}
