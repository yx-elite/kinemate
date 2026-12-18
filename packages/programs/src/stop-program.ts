import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { GRACE_MS, runProgram } from "./run-program.ts";

/**
 * Ends the program and every program it started, if it still runs, and waits until it has ended.
 * On Windows `taskkill /T` ends the whole tree. Elsewhere a program from `startProgram` leads its
 * own process group, and the group is asked to end; a group still there after `graceMs` is ended by
 * force. Any other program is ended alone, the same way.
 */
export async function stopProgram(child: ChildProcess | undefined, graceMs = GRACE_MS): Promise<void> {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const pid = child.pid;
  const exited = once(child, "exit");
  const send = (signal: NodeJS.Signals) => {
    try {
      process.kill(-pid, signal);
    } catch {
      // No such group: the program was started some other way.
      child.kill(signal);
    }
  };
  if (process.platform === "win32") {
    const ended = await runProgram("taskkill", ["/pid", String(pid), "/T", "/F"], { env: process.env, timeoutMs: 10_000 }).catch(() => undefined);
    if (ended?.code !== 0) child.kill();
  } else send("SIGTERM");
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), graceMs)));
  const first = await Promise.race([exited, late]);
  clearTimeout(timer);
  if (first !== "late") return;
  // It didn't end when asked: end it, and all it started, by force.
  if (process.platform === "win32") child.kill();
  else send("SIGKILL");
  await exited;
}
