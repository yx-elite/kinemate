// Records the transcripts an adapter's contract plays, from a real program on the stand-in model
// (scripts/stand-in-model.ts): every case of the contract, each turn of it, cleaned, as
// packages/ai/test/<folder>/contract/<provider>-<version>-<case>.ndjson. No AI is asked, nothing is
// paid, and no sign-in is needed. Used by scripts/codex-contract-transcripts.ts and
// scripts/acp-stand-in-transcripts.ts. With `--scenario <case>`, such as "shared chat", it records
// only that case.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { RunEvent } from "@kinemate/schema";
import type { Run, RunSettings } from "../src/adapter.ts";
import { programVersion } from "../src/acp/find-program.ts";
import type { RecordedFrame } from "../src/acp/recording.ts";
import type { ContractCase } from "../src/testing/contract.ts";
import { PYTHON, REPO, writeRunFolder } from "../src/testing/index.ts";
import { SHARED_CHAT, writeConveyorRunFolder } from "../src/testing/shared-chat.ts";
import type { TranscriptHeader } from "../src/testing/transcript.ts";
import { type StandInApi, type StandInScript, startStandIn } from "./stand-in-model.ts";

/** The program a recorder runs, from `--program`, and its version. Ends the script when it is missing. */
export async function programFromArgs(use: string): Promise<{ program: string; version: string; args: Record<string, string | boolean | undefined> }> {
  const { values } = parseArgs({ args: process.argv.slice(2).filter((arg) => arg !== "--"), options: { program: { type: "string" }, kind: { type: "string" }, scenario: { type: "string" } } });
  if (!values.program) {
    console.error(`Use: ${use}`);
    process.exit(2);
  }
  const program = path.resolve(values.program);
  const found = await programVersion(program, ["--version"], process.env);
  if (!found) throw new Error(`${program} doesn't say its version.`);
  return { program, version: found.version, args: values };
}

/** What one program brings to the recorder. */
export type Recording<C> = {
  provider: string;
  version: string;
  /** The folder under packages/ai/test the transcripts go in, such as "codex". */
  folder: string;
  api: StandInApi;
  /** The model the turns ask for. */
  model: string;
  /** The stand-in's answers for each case, one script per turn. */
  scripts: Partial<Record<ContractCase, StandInScript[]>>;
  /** Readies "your own" settings of the program in `root`, pointed at the stand-in on `url`. */
  prepare(root: string, url: string): Promise<void>;
  /** The connection one turn starts with, which hands each frame to `onFrame`. */
  connect(root: string, onFrame: (direction: "send" | "receive", frame: unknown) => void): C;
  start(settings: RunSettings, connection: C): Promise<Run>;
  /** The cleaned transcript of one turn. `ids` numbers ids the same way across the turns of one chat. */
  transcript(frames: RecordedFrame[], root: string, header: Omit<TranscriptHeader, "type" | "protocol">, folder: string, ids: Map<string, string>): string;
  /** The label of the frame with the program's first words: a crash is the one turn, cut after it. */
  firstWords: string;
  /** The one case to record, from `--scenario`. Without it, every case. */
  only?: string;
};

/**
 * The shared chat's transcript with each tool box call's whole input: the cleaning cuts the lists in
 * it, and the fake program must hand the tool box the very proposal the stand-in handed in.
 */
function withWholeCalls(text: string): string {
  const calls = [...SHARED_CHAT.calls];
  const lines = text.split("\n").map((line) => {
    if (!line.startsWith('{"type":"tool"')) return line;
    const entry = JSON.parse(line) as { name: string; args: unknown };
    const at = calls.findIndex((call) => call.name === entry.name);
    if (at < 0) throw new Error(`The shared chat never calls ${entry.name} here.`);
    const [call] = calls.splice(at, 1);
    return JSON.stringify({ ...entry, args: call?.args });
  });
  if (calls.length > 0) throw new Error(`The program never called ${calls.map((call) => call.name).join(", ")}.`);
  return lines.join("\n");
}

/** Records every case of `recording`, and the crash cut from the one turn. */
export async function recordContract<C>(recording: Recording<C>): Promise<void> {
  const { provider, version } = recording;
  const out = path.join(REPO, "packages", "ai", "test", recording.folder, "contract");
  const scratch = path.join(REPO, ".cache", `${provider}-contract`);
  await rm(scratch, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await mkdir(scratch, { recursive: true });
  const standIn = await startStandIn([], recording.api);
  const note = `Recorded from a real ${provider} ${version} on a stand-in model service (scripts/contract-recorder.ts): no AI was asked.`;
  const fileOf = (scenario: string, turn = 0) => path.join(out, `${provider}-${version}-${scenario.replace(/ /g, "-")}${turn > 0 ? `-${turn + 1}` : ""}.ndjson`);

  const cases = (Object.entries(recording.scripts) as [ContractCase, StandInScript[]][]).filter(([scenario]) => !recording.only || scenario === recording.only);
  for (const [scenario, scripts] of cases) {
    const root = await mkdtemp(path.join(scratch, `${scenario.replace(/ /g, "-")}-`));
    const chat = path.join(root, "chat");
    await mkdir(chat, { recursive: true });
    await recording.prepare(root, standIn.url);
    const ids = new Map<string, string>();
    let session: Extract<RunEvent, { type: "session" }> | undefined;
    for (const [at, script] of scripts.entries()) {
      standIn.play(script);
      const empty = await mkdtemp(path.join(root, "run-"));
      const folder = scenario === "shared chat" ? await writeConveyorRunFolder(empty) : await writeRunFolder(empty);
      const frames: RecordedFrame[] = [];
      const startedAt = performance.now();
      const connection = recording.connect(root, (direction, frame) => frames.push({ direction, at: performance.now() - startedAt, frame }));
      let run: Run | undefined;
      run = await recording.start(
        {
          python: PYTHON,
          folder,
          work: chat,
          message: at === 0 ? "What moves here?" : "And how far?",
          model: recording.model,
          quietLimitMs: 60_000,
          ...(session && { resume: session.id, ...(session.total && { before: session.total }), fresh: "The chat so far: …" }),
          onEvent(event) {
            if (event.type === "question") void run?.answer(event.id, scenario === "shared chat" ? SHARED_CHAT.answer : "Up");
            if (scenario === "stop" && event.type === "text") run?.stop();
            if (event.type === "session") session = event;
          },
        },
        connection,
      );
      const end = await run.ended;
      console.log(`${scenario}, turn ${at + 1}: ${end.end}${end.message ? ` (${end.message})` : ""}, ${frames.length} frames`);
      const header = { provider, version, scenario: `contract: ${scenario}${at > 0 ? `, turn ${at + 1}` : ""}`, note };
      const text = recording.transcript(frames, root, header, folder, ids);
      await writeFile(fileOf(scenario, at), scenario === "shared chat" ? withWholeCalls(text) : text);
    }
  }
  await standIn.close();

  // A crash can't be recorded on purpose: it is the one turn, cut after the program's first words, where it ends.
  if (cases.some(([scenario]) => scenario === "one turn")) {
    const oneTurn = (await readFile(fileOf("one turn"), "utf8")).split("\n").filter(Boolean);
    const said = oneTurn.findIndex((line) => line.includes(`"label":"${recording.firstWords}"`));
    const header = { ...JSON.parse(oneTurn[0] as string), scenario: "contract: crash", note: `${note} Cut from the one turn after the program's first words, where it ends.` };
    await writeFile(fileOf("crash"), [JSON.stringify(header), ...oneTurn.slice(1, said + 1), JSON.stringify({ type: "exit", status: 1 })].join("\n") + "\n");
  }
  await rm(scratch, { recursive: true, force: true });
  console.log(`Transcripts: ${path.relative(REPO, out)}`);
}
