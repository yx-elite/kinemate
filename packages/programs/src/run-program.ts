import { spawn } from "node:child_process";

type ProgramOutput = { code: number | null; stdout: string; stderr: string; timedOut: boolean };

/** A `.js` file runs with this same Node. Anything else runs on its own. */
export function commandFor(program: string, args: readonly string[]): { file: string; args: string[] } {
  return /\.[cm]?js$/i.test(program) ? { file: process.execPath, args: [program, ...args] } : { file: program, args: [...args] };
}

/** How long a program may take to end once asked, before it is ended by force. */
export const GRACE_MS = 2_000;

/**
 * Starts a program without a shell, collects what it prints, and stops it after `timeoutMs`, by
 * force `graceMs` later if it doesn't end when asked.
 * Rejects only when the program can't start at all, such as when the file is missing.
 */
export function runProgram(
  program: string,
  args: readonly string[],
  options: { env: Record<string, string | undefined>; timeoutMs: number; graceMs?: number },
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
    let force: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
      // A program that doesn't end when asked is ended by force, and its output let go, so a program
      // it started that still holds the output can't keep the caller waiting.
      force = setTimeout(() => {
        child.kill("SIGKILL");
        child.stdout.destroy();
        child.stderr.destroy();
      }, options.graceMs ?? GRACE_MS);
    }, options.timeoutMs);
    const done = () => {
      clearTimeout(timer);
      clearTimeout(force);
    };
    child.on("error", (error) => {
      done();
      reject(error);
    });
    child.on("close", (code) => {
      done();
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}
