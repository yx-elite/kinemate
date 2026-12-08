import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { runProgram } from "./run-program.ts";

/**
 * Ends the program and every program it started, if it still runs, and waits until it has ended.
 * On Windows `taskkill /T` ends the whole tree. Elsewhere a program from `startProgram` leads its
 * own process group, and the group is ended. Any other program is ended alone.
 */
export async function stopProgram(child: ChildProcess | undefined): Promise<void> {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  if (process.platform === "win32") {
    const ended = await runProgram("taskkill", ["/pid", String(child.pid), "/T", "/F"], { env: process.env, timeoutMs: 10_000 }).catch(() => undefined);
    if (ended?.code !== 0) child.kill();
  } else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // No such group: the program was started some other way.
      child.kill();
    }
  }
  await exited;
}
