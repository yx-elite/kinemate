import { type ChildProcess, spawn } from "node:child_process";
import { commandFor } from "@kinemate/programs";

/** The version of the installed app, as Kinemate introduces itself in `initialize`. The app tells it to the helper it starts; a copy run from the code is of no release. */
export const KINEMATE_VERSION = process.env.KINEMATE_APP_VERSION || "0.0.0";

/** Which way a frame went: Kinemate sent it, or the program did. */
export type Direction = "send" | "receive";

/** A program Kinemate started, which talks one line at a time on its standard input and output. */
export type LinesProgram = {
  child: ChildProcess;
  /** Settles once the program has ended. */
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  /** The last lines it wrote on its standard error, for a message when it fails. */
  stderr(): string;
  /** Writes one line to its standard input, when it can still take one. */
  write(line: string): void;
};

/** How much of its standard error is kept. */
const STDERR_KEEP = 8000;

/**
 * Starts `program` without a shell, in its own process group on macOS and Linux so `stopProgram`
 * ends whatever it starts, such as the tool box. Each line it writes goes to `onLine`, without its
 * line ending ("\n", or "\r\n" as on Windows); `onClose` runs once its output ends.
 */
export function startWithLines(program: string, args: readonly string[], options: { cwd: string; env: Record<string, string | undefined> }, onLine: (line: string) => void, onClose: () => void): LinesProgram {
  const command = commandFor(program, args);
  // A cast, because Next.js makes NODE_ENV a required name in every environment's type.
  const child = spawn(command.file, command.args, { cwd: options.cwd, env: options.env as NodeJS.ProcessEnv, stdio: "pipe", detached: process.platform !== "win32", windowsHide: true });
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (text: string) => (stderr = (stderr + text).slice(-STDERR_KEEP)));
  // A program that is gone can't take more input; the run says so through its ending.
  child.stdin.on("error", () => {});
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => child.once("close", (code, signal) => resolve({ code, signal })));
  child.once("error", (error) => (stderr += `\n${error.message}`));
  // Not Node's `readline`: it also ends a line at U+2028 and U+2029, which a message in JSON may hold.
  const take = (line: string) => line.trim() && onLine(line.replace(/\r$/, ""));
  let rest = "";
  child.stdout.setEncoding("utf8").on("data", (text: string) => {
    const lines = (rest + text).split("\n");
    rest = lines.pop() ?? "";
    lines.forEach(take);
  });
  child.stdout.on("end", () => {
    take(rest);
    onClose();
  });
  return {
    child,
    exited,
    stderr: () => stderr,
    write(line) {
      if (child.stdin.writable) child.stdin.write(`${line}\n`);
    },
  };
}

/** The last line a program wrote on its standard error that says something. */
export function stderrLine(stderr: string): string {
  return (
    stderr
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .at(-1) ?? ""
  );
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
