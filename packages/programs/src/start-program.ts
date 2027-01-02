import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { open } from "node:fs/promises";
import { createInterface } from "node:readline";
import { commandFor } from "./run-program.ts";

/** A program that runs. `lines` gives its standard output one line at a time, in order. */
export type StartedProgram = {
  child: ChildProcess;
  lines: AsyncIterable<string>;
  /** Settles once the program has ended, with its exit code, or the signal that ended it. */
  ended: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
};

/**
 * Starts a program without a shell. Its standard error goes straight into the file `errorLog`, so
 * the log stays whole even if this process ends first. Rejects only when the program can't start
 * at all, such as when the file is missing. Stop it with `stopProgram`, which also ends every
 * program it started. With `input` its standard input is open, to write to through `child.stdin`.
 */
export async function startProgram(
  program: string,
  args: readonly string[],
  options: { env: Record<string, string | undefined>; errorLog: string; cwd?: string; input?: boolean },
): Promise<StartedProgram> {
  const command = commandFor(program, args);
  const log = await open(options.errorLog, "a");
  let child: ChildProcess;
  try {
    // Its own process group on macOS and Linux, so `stopProgram` can end its children too.
    // A cast, because Next.js makes NODE_ENV a required name in every environment's type.
    child = spawn(command.file, command.args, {
      cwd: options.cwd,
      env: options.env as NodeJS.ProcessEnv,
      stdio: [options.input ? "pipe" : "ignore", "pipe", log.fd],
      detached: process.platform !== "win32",
      windowsHide: true,
    });
    await Promise.race([once(child, "spawn"), once(child, "error").then(([error]) => Promise.reject(error))]);
  } finally {
    // The program has its own copy of the file now. Nothing waits for this: a slow disk could close it only after a quick
    // program has ended, and its lines and its end would come before anyone listens.
    void log.close().catch(() => {});
  }
  const ended = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => child.once("close", (code, signal) => resolve({ code, signal })));
  // crlfDelay: a Windows line ending "\r\n" ends one line, never two.
  const lines = createInterface({ input: child.stdout!, crlfDelay: Infinity });
  return { child, lines, ended };
}
