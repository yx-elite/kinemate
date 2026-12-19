import { chmod, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FakeAnswer, FakeSettings } from "./fake-program-main.ts";
import type { ToolboxCall } from "./shared-chat.ts";

export type { FakeAnswer } from "./fake-program-main.ts";

/** One start of a fake program, as it wrote it down: its arguments, folder, environment and process number. */
export type FakeCall = { args: string[]; cwd: string; env: Record<string, string>; pid: number };

/** What a fake program, once it ran, wrote down when a frame didn't fit its transcript. */
export type FakeMismatch = { cursor: number; label: string; expected: unknown; actual: unknown; message: string };

export type FakeProgram = {
  /**
   * The program to point Kinemate at: a `sh` launcher on macOS and Linux, a `.cmd` launcher on
   * Windows. A `.cmd` file can't start without a shell, so on Windows it is for code that finds
   * the program behind a launcher, as Kinemate does for Claude Code.
   */
  program: string;
  /** The `.mjs` stub itself, which starts anywhere with Node (`commandFor` in `@kinemate/programs`). */
  script: string;
  /** Changes what it answers from its next start on. */
  answer(answers: FakeAnswer[], env?: Record<string, string>): Promise<void>;
  /** Each start so far. */
  calls(): Promise<FakeCall[]>;
  /** The frame that didn't fit its transcript, if one didn't. */
  mismatch(): Promise<FakeMismatch | null>;
  /** How much of its transcript it used, of how much, or null before it played one. */
  used(): Promise<{ used: number; total: number } | null>;
  /** Each call it made of the real tool box, with whether the tool box refused it. */
  tools(): Promise<(ToolboxCall & { failed: boolean })[]>;
};

/** The body every stub starts. Plain Node runs it as it is. */
const MAIN = new URL("./fake-program-main.ts", import.meta.url).href;

/**
 * Writes a fake command-line program called `name` into `folder`, for a program Kinemate can't
 * install in a test: a `.mjs` stub, its launcher, and a JSON side file with its answers (`answers`)
 * and the environment it adds to its own (`env`). The side file, not the environment it was started
 * with, says what it does, so an adapter that cleans the environment can't change the test. It
 * writes down every start, for argument checks. Use it for version checks, exit codes and error
 * words, and with a transcript for a whole conversation.
 */
export async function writeFakeProgram(folder: string, name: string, answers: FakeAnswer[], env?: Record<string, string>): Promise<FakeProgram> {
  const file = (ending: string) => path.join(folder, `${name}${ending}`);
  const script = file(".mjs");
  const side = file(".json");
  const settings = (answers: FakeAnswer[], env?: Record<string, string>): FakeSettings => ({ answers, env, calls: file(".calls.jsonl"), mismatch: file(".mismatch.json"), used: file(".used.json"), tools: file(".tools.jsonl") });
  await writeFile(side, JSON.stringify(settings(answers, env)));
  await writeFile(script, `import { runFake } from ${JSON.stringify(MAIN)};\nawait runFake(new URL(${JSON.stringify(`./${name}.json`)}, import.meta.url));\n`);

  let program: string;
  if (process.platform === "win32") {
    // As npm and pnpm write them: with Windows line ends, starting the stub next to the launcher.
    program = file(".cmd");
    await writeFile(program, ["@SETLOCAL", `@"${process.execPath}" "%~dp0\\${name}.mjs" %*`].join("\r\n"));
  } else {
    program = file("");
    await writeFile(program, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
    await chmod(program, 0o755);
  }

  const json = async <T>(ending: string): Promise<T | null> => {
    const text = await readFile(file(ending), "utf8").catch(() => null);
    return text === null ? null : (JSON.parse(text) as T);
  };
  const lines = async <T>(ending: string): Promise<T[]> => {
    const text = await readFile(file(ending), "utf8").catch(() => "");
    return text
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as T);
  };
  return {
    program,
    script,
    answer: (answers, env) => writeFile(side, JSON.stringify(settings(answers, env))),
    calls: () => lines<FakeCall>(".calls.jsonl"),
    mismatch: () => json<FakeMismatch>(".mismatch.json"),
    used: () => json<{ used: number; total: number }>(".used.json"),
    tools: () => lines<ToolboxCall & { failed: boolean }>(".tools.jsonl"),
  };
}
