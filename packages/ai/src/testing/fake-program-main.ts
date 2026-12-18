// The body of every fake program `writeFakeProgram` writes. Plain Node runs it, without a build, so
// it imports nothing but Node itself and the transcript player.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { matchFrame, readTranscript, Replayer, TranscriptMismatch } from "./transcript.ts";

/**
 * What a fake program does when its arguments fit `args` (any arguments when left out): print
 * `stdout` and `stderr` and end with `exit`, never end (`hang`), or play the program's side of the
 * transcript in the file `transcript` over its input and output, one JSON frame per line.
 * `workspace` fills `<workspace>` in that transcript.
 */
export type FakeAnswer = { args?: unknown[]; stdout?: string; stderr?: string; exit?: number; hang?: boolean; transcript?: string; workspace?: string };

/** The side file next to the program: its answers, the environment it adds to its own, and where it writes things down. */
export type FakeSettings = { answers: FakeAnswer[]; env?: Record<string, string>; calls: string; mismatch: string; used: string };

/** Runs the fake program by the side file `settingsFile`. */
export async function runFake(settingsFile: URL): Promise<void> {
  const settings = JSON.parse(readFileSync(settingsFile, "utf8")) as FakeSettings;
  Object.assign(process.env, settings.env);
  const args = process.argv.slice(2);
  appendFileSync(settings.calls, `${JSON.stringify({ args, cwd: process.cwd(), env: process.env, pid: process.pid })}\n`);
  const answer = settings.answers.find((answer) => answer.args === undefined || matchFrame(answer.args, args));
  if (!answer) {
    process.stderr.write(`The fake program has no answer for: ${args.join(" ")}\n`);
    process.exitCode = 2;
    return;
  }
  if (answer.stdout) process.stdout.write(answer.stdout);
  if (answer.stderr) process.stderr.write(answer.stderr);
  if (answer.hang) return void setInterval(() => {}, 60_000);
  // Every way out sets the exit code and lets Node end by itself, once all output is written: a
  // forced exit can cut a long last line short on a pipe.
  process.exitCode = answer.transcript ? await play(settings, answer.transcript, answer.workspace) : (answer.exit ?? 0);
}

/** Plays the program's side of a transcript, writes down how far it got and any mismatch, and gives its exit code. */
async function play(settings: FakeSettings, file: string, workspace: string | undefined): Promise<number> {
  const replayer = new Replayer(readTranscript(readFileSync(file, "utf8")), workspace);
  const used = () => writeFileSync(settings.used, JSON.stringify(replayer.used()));
  const lines = createInterface({ input: process.stdin });
  const input = lines[Symbol.asyncIterator]();
  try {
    used();
    for (;;) {
      const step = replayer.next();
      for (const { frame, afterMs } of step.receive) {
        if (afterMs > 0) await new Promise((resolve) => setTimeout(resolve, afterMs));
        process.stdout.write(`${JSON.stringify(frame)}\n`);
        used();
      }
      if (step.then === "exit") return step.status ?? 0;
      // Waits for Kinemate's next frame. Once all is said, a closed input ends it as a program does,
      // and any frame still sent doesn't fit.
      const line = await input.next();
      if (line.done) return 0;
      try {
        replayer.send(JSON.parse(line.value));
        used();
      } catch (error) {
        const mismatch = error instanceof TranscriptMismatch ? error : new TranscriptMismatch(replayer.used().used, "(not JSON)", null, line.value);
        writeFileSync(settings.mismatch, JSON.stringify({ cursor: mismatch.cursor, label: mismatch.label, expected: mismatch.expected, actual: mismatch.actual, message: mismatch.message }));
        process.stderr.write(`${mismatch.message}\n`);
        return 1;
      }
    }
  } finally {
    // Let go of the input, so Node can end while Kinemate still holds it open.
    lines.close();
    process.stdin.destroy();
  }
}
