import { pbkdf2 } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, expect, test } from "vitest";
import { runProgram } from "./run-program.ts";
import { startProgram } from "./start-program.ts";
import { stopProgram } from "./stop-program.ts";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), "kinemate-programs-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

/** Runs `code` in a new Node program. */
const node = (code: string) => startProgram(process.execPath, ["-e", code], { env: process.env, errorLog: path.join(folder, "errors.log") });

const collect = async (lines: AsyncIterable<string>) => {
  const all = [];
  for await (const line of lines) all.push(line);
  return all;
};

const running = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("gives the lines in order, joins a line split across two writes, and reads Windows line endings", async () => {
  const program = await node(`
    process.stdout.write("one\\ntwo\\nthr");
    setTimeout(() => process.stdout.write("ee\\r\\nfour\\r\\n"), 50);
  `);
  expect(await collect(program.lines)).toEqual(["one", "two", "three", "four"]);
  expect(await program.ended).toEqual({ code: 0, signal: null });
});

test("keeps standard error in the log file", async () => {
  const program = await node(`console.error("broken"); process.exit(3)`);
  expect(await collect(program.lines)).toEqual([]);
  expect((await program.ended).code).toBe(3);
  expect(await readFile(path.join(folder, "errors.log"), "utf8")).toBe("broken\n");
});

/** Keeps Node's four disk threads busy for a moment, as slow files on a network drive do. */
const busyDisk = () => {
  for (let task = 0; task < 8; task++) pbkdf2("a", "b", 1_000_000, 64, "sha512", () => {});
};

test("a program that ends while the disk is busy still gives its lines, its errors and its end", async () => {
  const errorLog = path.join(folder, "errors.log");
  const program = await startProgram(process.execPath, ["-e", `console.log("done"); console.error("broken")`], {
    // Read as the program starts: its log is open by then, and not closed yet.
    get env() {
      busyDisk();
      return process.env;
    },
    errorLog,
  });
  const end = Promise.all([collect(program.lines), program.ended]);
  expect(await Promise.race([end, sleep(10_000, "never ended")])).toEqual([["done"], { code: 0, signal: null }]);
  expect(await readFile(errorLog, "utf8")).toBe("broken\n");
}, 30_000);

test("fails to start a program that doesn't exist", async () => {
  await expect(startProgram(path.join(folder, "missing"), [], { env: process.env, errorLog: path.join(folder, "errors.log") })).rejects.toThrow();
});

test("stopping a program also ends the program it started", async () => {
  const program = await node(`
    const { spawn } = require("node:child_process");
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    console.log(child.pid);
    setInterval(() => {}, 1000);
  `);
  const [first] = await Promise.all([program.lines[Symbol.asyncIterator]().next()]);
  const grandchild = Number(first.value);
  expect(running(grandchild)).toBe(true);

  await stopProgram(program.child);
  expect(running(program.child.pid!)).toBe(false);
  // The system may take a moment to end the second one.
  for (let wait = 0; wait < 50 && running(grandchild); wait++) await sleep(100);
  expect(running(grandchild)).toBe(false);
});

test("stopping a program that has ended does nothing", async () => {
  const program = await node(`process.exit(0)`);
  await program.ended;
  await expect(stopProgram(program.child)).resolves.toBeUndefined();
});

/** A program that ignores being asked to end (on Windows nothing is asked: it is always ended by force). */
const STUBBORN = `process.on("SIGTERM", () => {}); console.log("ready"); setInterval(() => {}, 1000);`;

test("stopping a program that ignores being asked ends it by force", async () => {
  const program = await node(STUBBORN);
  await program.lines[Symbol.asyncIterator]().next();
  const started = performance.now();
  await stopProgram(program.child, 300);
  expect(running(program.child.pid!)).toBe(false);
  expect(performance.now() - started).toBeLessThan(5_000);
});

test("a program run past its time that ignores being asked is ended by force", async () => {
  const output = await runProgram(process.execPath, ["-e", STUBBORN], { env: process.env, timeoutMs: 1_000, graceMs: 300 });
  expect(output).toMatchObject({ timedOut: true, stdout: "ready\n" });
});
