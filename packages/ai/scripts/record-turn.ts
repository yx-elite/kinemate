// Records one real Kinora turn through an ACP program or Codex, and writes it as a transcript for
// the tests. It runs your own program, signed in as you, so each recording uses your plan like one
// chat turn.
//
//   pnpm --filter @kinemate/ai record:acp -- --program agy --scenario find
//   pnpm --filter @kinemate/ai record:codex -- --scenario find
//   pnpm --filter @kinemate/ai score:real -- --program claude
//
// Scenarios, on the test conveyor (`uv run kinemate-make-test-machine conveyor`):
//   find    finds what moves, as the first turn of a chat, and scores the proposal.
//   stop    the same, stopped after Kinora's third tool.
//   resume  a second turn of the chat `find` recorded: it goes on from its session.
//   score   finds what moves and scores it, as `find`, on any AI, Claude Code too (`--program
//           claude`), but records nothing: it adds a line with the model, the cost, the time and the
//           score to .cache/real-runs/scores.jsonl, for the table in docs/ai-runs.md.
// Options: --model <id> and --effort <low|medium|high|xhigh> (the program's own default without).
// With --clean <folder>, it runs nothing and writes the transcript of a recording again from the
// frames it kept, such as after a change to the cleaning rules.
//
// Everything is kept in .cache/<acp|codex>-recordings/<program>/. The transcript goes to
// packages/ai/test/<acp|codex>/<program>-<version>-<scenario>.ndjson. Look at it by eye before you
// commit it.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { RunEvent, SessionTotal } from "@kinemate/schema";
import type { Run } from "../src/adapter.ts";
import { acpProgramVersion } from "../src/acp/find-program.ts";
import { type AcpKind, ACP_PROGRAMS } from "../src/acp/programs.ts";
import { CLEANING, type RecordedFrame, transcriptOf } from "../src/acp/recording.ts";
import { claudeCodeVersion } from "../src/claude/find-claude-code.ts";
import { codexVersion } from "../src/codex/checks.ts";
import { CODEX_CLEANING, codexTranscriptOf } from "../src/codex/recording.ts";
import { adapterFor, type Connection } from "../src/registry.ts";
import { runMessage, turnMessage } from "../src/run-prompt.ts";
import { PYTHON, REPO } from "../src/testing/index.ts";
import { keepProposal, narrator, partList, realRunFolder, score, testMachine } from "../src/testing/real-machine.ts";

type Kind = AcpKind | "codex" | "claude-code";
const PROGRAMS: Record<string, Kind> = { agy: "antigravity", antigravity: "antigravity", gemini: "gemini-cli", "gemini-cli": "gemini-cli", opencode: "opencode", codex: "codex", claude: "claude-code", "claude-code": "claude-code" };

/** Where each protocol's transcripts go, and how they are cleaned: ACP programs, or Codex's app server. */
const PROTOCOLS = {
  acp: { folder: "acp", cleaning: CLEANING, transcript: transcriptOf },
  codex: { folder: "codex", cleaning: CODEX_CLEANING, transcript: codexTranscriptOf },
};
const protocolOf = (kind: Kind) => PROTOCOLS[kind === "codex" ? "codex" : "acp"];
const nameOf = (kind: Kind) => (kind === "codex" ? "Codex" : kind === "claude-code" ? "Claude Code" : ACP_PROGRAMS[kind].name);
const versionOf = (kind: Kind) => (kind === "codex" ? codexVersion() : kind === "claude-code" ? claudeCodeVersion() : acpProgramVersion(ACP_PROGRAMS[kind]));
const SCENARIOS = ["find", "stop", "resume", "score"] as const;
const TIME_LIMIT_MS = 15 * 60_000;
/** The second turn's question: short, about what the first turn found. */
const RESUME_QUESTION = "Which part is the first stopper, and how far does it rise? Answer from what you found, in two lines.";

/** What a recording keeps beside its frames, to write its transcript again. */
type Recording = { kind: Kind; version: string; scenario: string; root: string; note: string };

/** The run folder's name inside a recording's root: a resumed turn keeps the first turn's `run` as it was. */
const runFolderOf = (scenario: string | undefined) => (scenario === "resume" ? "resume" : "run");

/** Writes the transcript of a recording into the test folder, and gives its path. */
async function writeTranscript(recording: Recording, frames: RecordedFrame[]): Promise<string> {
  const protocol = protocolOf(recording.kind);
  const fixture = path.join(REPO, "packages", "ai", "test", protocol.folder, `${recording.kind}-${recording.version}-${recording.scenario}.ndjson`);
  await mkdir(path.dirname(fixture), { recursive: true });
  const note = `${recording.note} ${protocol.cleaning}`;
  const folder = path.join(recording.root, runFolderOf(recording.scenario));
  await writeFile(fixture, protocol.transcript(frames, recording.root, { provider: recording.kind, version: recording.version, scenario: recording.scenario, note }, folder));
  return fixture;
}

const lines = async <T>(file: string): Promise<T[]> =>
  (await readFile(file, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: { program: { type: "string" }, scenario: { type: "string" }, model: { type: "string" }, effort: { type: "string" }, clean: { type: "string" } },
});

if (values.clean) {
  const run = path.join(path.resolve(values.clean), runFolderOf(values.scenario));
  const recording = JSON.parse(await readFile(path.join(run, "recording.json"), "utf8")) as Recording;
  const fixture = await writeTranscript(recording, await lines<RecordedFrame>(path.join(run, "frames.jsonl")));
  console.log(`Transcript: ${path.relative(REPO, fixture)}`);
  process.exit(0);
}

const kind = PROGRAMS[values.program ?? ""];
const scenario = SCENARIOS.find((name) => name === values.scenario);
// Claude Code only scores here: its turns are recorded by claude/real-run.test.ts.
if (!kind || !scenario || (kind === "claude-code" && scenario !== "score")) {
  console.error("Use: record:acp -- --program <agy|gemini|opencode>, or record:codex --, then --scenario <find|stop|resume> [--model <id>] [--effort <level>], or --clean <folder>; or score:real -- --program <claude|codex|agy|gemini|opencode>");
  process.exit(2);
}
const recordsFrames = scenario !== "score";
const found = await versionOf(kind);
if (!found) {
  console.error(`${nameOf(kind)} isn't installed.`);
  process.exit(1);
}
// What a chat turn gets too, such as how Codex is signed in.
const connection = await adapterFor(kind).connect();
if ("missing" in connection) {
  console.error(connection.missing);
  process.exit(1);
}

const home = recordsFrames ? path.join(REPO, ".cache", `${protocolOf(kind).folder}-recordings`, kind) : path.join(REPO, ".cache", "real-runs", kind);
const machineFolder = path.join(home, "machine");
const chatFile = path.join(home, "chat.json");
await mkdir(machineFolder, { recursive: true });
const machine = await testMachine("conveyor", machineFolder);
const lists = await partList(machine.step, machineFolder);

/** The chat `find` recorded, which `resume` goes on from. */
type Chat = { root: string; session: string; total?: SessionTotal };
const before = scenario === "resume" ? (JSON.parse(await readFile(chatFile, "utf8")) as Chat) : undefined;
// Every recording works in a root of its own, with the chat's folder and the run folder inside, so
// the transcript's paths are the same for every test. A resumed turn works in the chat it goes on from.
const root = before?.root ?? path.join(home, `${scenario}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
const chat = path.join(root, "chat");
const run = path.join(root, runFolderOf(scenario));
await rm(run, { recursive: true, force: true });
await mkdir(chat, { recursive: true });
const { request, parts } = await realRunFolder(run, lists, "y");

const frames: RecordedFrame[] = [];
const events: RunEvent[] = [];
const startedAt = performance.now();
let started: Run | undefined;
const tell = narrator(() => started);
let tools = 0;
let session = before?.session;
let total = before?.total;
started = await adapterFor(kind).startRun(
  {
    python: PYTHON,
    folder: run,
    work: chat,
    message: scenario === "resume" ? turnMessage({ message: RESUME_QUESTION, find: false }) : runMessage(""),
    ...(before && { resume: before.session, ...(before.total && { before: before.total }), fresh: turnMessage({ message: RESUME_QUESTION, find: false }) }),
    model: values.model ?? "",
    ...(values.effort && { effort: values.effort as "low" }),
    quietLimitMs: TIME_LIMIT_MS,
    onProposal: (proposal) => keepProposal(proposal, request.proposals, request.check, parts),
    onEvent(event) {
      events.push(event);
      tell(event);
      if (event.type === "tool" && ++tools === 3 && scenario === "stop") void started?.stop();
      if (event.type === "session") [session, total] = [event.id, event.total ?? total];
    },
  },
  // Only ACP programs and Codex are recorded here, and both take `onFrame`.
  recordsFrames ? ({ ...connection, onFrame: (direction: string, frame: unknown) => frames.push({ direction: direction as RecordedFrame["direction"], at: performance.now() - startedAt, frame }) } as Connection) : connection,
);
const end = await started.ended;
await writeFile(path.join(run, "events.jsonl"), events.map((event) => `${JSON.stringify(event)}\n`).join(""));
await writeFile(path.join(run, "frames.jsonl"), frames.map((frame) => `${JSON.stringify(frame)}\n`).join(""));
console.log(
  [
    `Ended: ${end.end}${end.message ? ` (${end.message})` : ""}`,
    `${end.seconds.toFixed(0)} s, ${tools} tool calls, ${frames.length} frames`,
    `Tokens: ${JSON.stringify(end.tokens)}`,
    `Kept in ${root}`,
  ].join("\n"),
);
if (scenario === "find" && session) await writeFile(chatFile, JSON.stringify({ root, session, total } satisfies Chat));

let scored = "";
if (scenario === "find" || scenario === "score") {
  const proposal = await readFile(request.proposal, "utf8").catch(() => undefined);
  if (proposal) {
    const result = await score(request.proposal, machine.truth);
    scored = result.stdout.trim();
    await writeFile(path.join(run, "score.txt"), result.stdout);
  } else scored = "No proposal was handed in.";
  console.log(scored);
}

if (!recordsFrames) {
  // The model that did most of the turn, by its tokens, as the program named it.
  const models = Object.entries(started.models()).sort(([, a], [, b]) => b.in + b.out - (a.in + a.out));
  const line = { at: new Date().toISOString(), provider: kind, version: found.version, model: models[0]?.[0] ?? values.model ?? "its default", end: end.end, seconds: Math.round(end.seconds), tools, usd: end.usd, usdExact: end.usdExact, tokens: end.tokens, score: scored.split("\n").at(-1) };
  await writeFile(path.join(REPO, ".cache", "real-runs", "scores.jsonl"), `${JSON.stringify(line)}\n`, { flag: "a" });
  console.log(`${nameOf(kind)} ${found.version}, ${line.model}: ${line.seconds} s, US $${end.usd.toFixed(2)}${end.usdExact ? "" : " (estimate)"}, ${line.score}`);
  process.exit(0);
}

const recording: Recording = {
  kind,
  version: found.version,
  scenario,
  root,
  note: [
    `A real ${scenario} turn of Kinora on the test conveyor, recorded with ${nameOf(kind)} ${found.version} by scripts/record-turn.ts.`,
    `It ended ${end.end} after ${end.seconds.toFixed(0)} s and ${tools} tool calls.`,
    scored && `Score: ${scored.split("\n").at(-1)}.`,
  ]
    .filter(Boolean)
    .join(" "),
};
await writeFile(path.join(run, "recording.json"), JSON.stringify(recording));
console.log(`Transcript: ${path.relative(REPO, await writeTranscript(recording, frames))}`);
