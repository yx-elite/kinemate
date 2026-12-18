import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { commandFor, runProgram } from "@kinemate/programs";
import { afterAll, describe, expect, it } from "vitest";
import { writeFakeProgram } from "./fake-program.ts";

const scratch: string[] = [];
afterAll(() => Promise.all(scratch.map((folder) => rm(folder, { recursive: true, force: true }))));
async function folder(): Promise<string> {
  const made = await mkdtemp(path.join(os.tmpdir(), "km-fake-"));
  scratch.push(made);
  return made;
}

const env = { PATH: process.env.PATH ?? "" };

describe("a fake program", () => {
  it("answers each start by its arguments, and writes down every start", async () => {
    const fake = await writeFakeProgram(await folder(), "codex", [
      { args: ["--version"], stdout: "codex-cli 1.2.3\n" },
      { args: ["login", "status"], stderr: "Not logged in\n", exit: 1 },
      { args: ["exec", "<any>"], stdout: "ran\n" },
    ]);
    expect(await runProgram(fake.script, ["--version"], { env, timeoutMs: 10_000 })).toMatchObject({ code: 0, stdout: "codex-cli 1.2.3\n" });
    expect(await runProgram(fake.script, ["login", "status"], { env, timeoutMs: 10_000 })).toMatchObject({ code: 1, stderr: "Not logged in\n" });
    expect(await runProgram(fake.script, ["exec", "--json"], { env, timeoutMs: 10_000 })).toMatchObject({ code: 0, stdout: "ran\n" });
    expect(await runProgram(fake.script, ["what"], { env, timeoutMs: 10_000 })).toMatchObject({ code: 2 });
    expect((await fake.calls()).map((call) => call.args)).toEqual([["--version"], ["login", "status"], ["exec", "--json"], ["what"]]);
  });

  it("starts through its launcher, and takes its environment from the side file, not from who started it", async () => {
    const fake = await writeFakeProgram(await folder(), "gemini", [{ stdout: "hello\n" }], { FAKE_MODE: "quiet" });
    if (process.platform === "win32") {
      // A .cmd launcher, with Windows line ends, that starts the stub beside it.
      const text = await readFile(fake.program, "utf8");
      expect(text).toContain("\r\n");
      expect(text).toContain('"%~dp0\\gemini.mjs" %*');
    } else {
      expect(await runProgram(fake.program, ["--anything"], { env: {}, timeoutMs: 10_000 })).toMatchObject({ code: 0, stdout: "hello\n" });
    }
    await runProgram(fake.script, [], { env, timeoutMs: 10_000 });
    expect((await fake.calls()).at(-1)?.env.FAKE_MODE).toBe("quiet");
  });

  it("hangs when asked, so a test can check that Kinemate gives up", async () => {
    const fake = await writeFakeProgram(await folder(), "slow", [{ hang: true }]);
    expect(await runProgram(fake.script, [], { env, timeoutMs: 500 })).toMatchObject({ timedOut: true });
  });

  /** Starts the fake and talks to it a line at a time. */
  function talk(script: string) {
    const command = commandFor(script, []);
    const child = spawn(command.file, command.args, { stdio: ["pipe", "pipe", "pipe"] });
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    const exited = new Promise<number | null>((resolve) => child.on("close", resolve));
    return {
      say: (frame: object) => child.stdin.write(`${JSON.stringify(frame)}\n`),
      hear: async () => JSON.parse((await lines.next()).value as string) as unknown,
      close: () => child.stdin.end(),
      exited,
    };
  }

  it("plays a transcript over its input and output, and says how much of it was used", async () => {
    const place = await folder();
    const transcript = path.join(place, "turn.ndjson");
    const entries = [
      { type: "transcript", provider: "example", protocol: "json-rpc", version: "1.0.0", scenario: "one turn", note: "Written by hand." },
      { type: "send", label: "initialize", frame: { jsonrpc: "2.0", id: 0, method: "initialize", params: { cwd: "<workspace>", client: "<any>" } } },
      { type: "receive", label: "initialized", frame: { jsonrpc: "2.0", id: 0, result: { cwd: "<workspace>" } } },
      { type: "send", label: "prompt", frame: { jsonrpc: "2.0", id: 1, method: "prompt", params: { text: "What moves?" } } },
      { type: "receive", label: "said", frame: { jsonrpc: "2.0", method: "update", params: { text: "A stopper." } }, afterMs: 10 },
      { type: "receive", label: "done", frame: { jsonrpc: "2.0", id: 1, result: { stop: "end_turn" } } },
      { type: "exit", status: 0 },
    ];
    await writeFile(transcript, entries.map((entry) => JSON.stringify(entry)).join("\n"));
    const fake = await writeFakeProgram(place, "agent", [{ transcript, workspace: place }]);

    const program = talk(fake.script);
    program.say({ jsonrpc: "2.0", id: 0, method: "initialize", params: { cwd: place, client: { name: "kinemate" } } });
    expect(await program.hear()).toEqual({ jsonrpc: "2.0", id: 0, result: { cwd: place } });
    program.say({ jsonrpc: "2.0", id: 1, method: "prompt", params: { text: "What moves?" } });
    expect(await program.hear()).toEqual({ jsonrpc: "2.0", method: "update", params: { text: "A stopper." } });
    expect(await program.hear()).toEqual({ jsonrpc: "2.0", id: 1, result: { stop: "end_turn" } });
    expect(await program.exited).toBe(0);
    expect(await fake.used()).toEqual({ used: 6, total: 6 });
    expect(await fake.mismatch()).toBeNull();

    // A frame that doesn't fit ends the program, and says where and what.
    const wrong = talk(fake.script);
    wrong.say({ jsonrpc: "2.0", id: 0, method: "initialise", params: { cwd: place, client: {} } });
    expect(await wrong.exited).toBe(1);
    expect(await fake.mismatch()).toMatchObject({ cursor: 0, label: "initialize", actual: { method: "initialise" } });
    expect(await fake.used()).toEqual({ used: 0, total: 6 });
  });

  /** Writes a transcript of `entries` after its header into `place`, and a fake that plays it there. */
  async function playing(place: string, entries: object[]) {
    const transcript = path.join(place, "turn.ndjson");
    const header = { type: "transcript", provider: "example", protocol: "json-rpc", version: "1.0.0", scenario: "a test", note: "Written by hand." };
    await writeFile(transcript, [header, ...entries].map((entry) => JSON.stringify(entry)).join("\n"));
    return writeFakeProgram(place, "agent", [{ transcript, workspace: place }]);
  }

  it("writes a long last line out whole before it ends", async () => {
    const text = "x".repeat(256 * 1024);
    const fake = await playing(await folder(), [
      { type: "send", label: "prompt", frame: { id: 1, method: "prompt" } },
      { type: "receive", label: "long", frame: { id: 1, result: { text } } },
      { type: "exit", status: 0 },
    ]);
    const program = talk(fake.script);
    program.say({ id: 1, method: "prompt" });
    expect(await program.hear()).toEqual({ id: 1, result: { text } });
    expect(await program.exited).toBe(0);
  });

  it("fails a frame sent after the transcript ends, and ends well when the input just closes", async () => {
    const fake = await playing(await folder(), [
      { type: "send", label: "prompt", frame: { id: 1, method: "prompt" } },
      { type: "receive", label: "done", frame: { id: 1, result: {} } },
    ]);
    const extra = talk(fake.script);
    extra.say({ id: 1, method: "prompt" });
    expect(await extra.hear()).toEqual({ id: 1, result: {} });
    extra.say({ id: 2, method: "prompt" });
    expect(await extra.exited).toBe(1);
    expect(await fake.mismatch()).toMatchObject({ cursor: 2, label: "(nothing more is sent)", actual: { id: 2 } });

    const closed = talk(fake.script);
    closed.say({ id: 1, method: "prompt" });
    expect(await closed.hear()).toEqual({ id: 1, result: {} });
    closed.close();
    expect(await closed.exited).toBe(0);
    expect(await fake.used()).toEqual({ used: 2, total: 2 });
  });
});
