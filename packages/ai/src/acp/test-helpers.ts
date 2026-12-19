import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { RunEvent } from "@kinemate/schema";
import type { Run, RunSettings } from "../adapter.ts";
import { type FakeProgram, PYTHON, writeFakeProgram, writeRunFolder } from "../testing/index.ts";
import type { AcpKind } from "./programs.ts";
import { startAcpRun } from "./run.ts";

// For tests of the ACP adapter: one turn against a fake program that plays a transcript.

const scratch: string[] = [];

/** Deletes the folders the turns so far worked in. Call it in `afterAll`. */
export const cleanUpTurns = () => Promise.all(scratch.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));

/** The fake program to start: its launcher, or on Windows the script behind it, as `findAcpProgram` gives it. */
export const programOf = (fake: FakeProgram) => (process.platform === "win32" ? fake.script : fake.program);

/** A transcript file, or its lines, which the turn writes into its folder. */
export type TurnTranscript = string | object[];

/**
 * Plays one turn of `kind` against a fake program playing `transcript`, in a folder laid out as the
 * recorder's: the chat's folder and the run folder (`run`, with the two-part machine) side by side.
 * `<workspace>` is that folder. Gives the events, the end, every frame Kinemate sent, and the fake.
 */
export async function playTurn(kind: AcpKind, transcript: TurnTranscript, more: Partial<RunSettings> = {}, onEvent: (event: RunEvent, run: Run) => void = () => {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "km-acp-turn-"));
  scratch.push(root);
  const chat = path.join(root, "chat");
  const folder = path.join(root, "run");
  await mkdir(chat, { recursive: true });
  await mkdir(folder, { recursive: true });
  await writeRunFolder(folder);
  let file = transcript;
  if (typeof file !== "string") {
    const header = { type: "transcript", provider: kind, protocol: "acp", version: "0.0.0", scenario: "a test", note: "Made by hand for a test." };
    await writeFile(path.join(root, "turn.ndjson"), [header, ...file].map((line) => JSON.stringify(line)).join("\n"));
    file = path.join(root, "turn.ndjson");
  }
  const fake = await writeFakeProgram(root, "program", [{ transcript: file, workspace: root }]);
  const events: RunEvent[] = [];
  const sent: unknown[] = [];
  let started: Run | undefined;
  started = await startAcpRun(
    { python: PYTHON, folder, work: chat, message: "What moves here?", model: "", quietLimitMs: 60_000, ...more, onEvent: (event) => (events.push(event), started && onEvent(event, started)) },
    { kind, program: programOf(fake), onFrame: (direction, frame) => direction === "send" && sent.push(frame) },
  );
  const end = await started.ended;
  return { events, end, sent, fake };
}
