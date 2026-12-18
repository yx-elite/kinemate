// Writes the transcripts the Codex adapter's contract plays (src/codex/contract.test.ts), as
// packages/ai/test/codex/contract/codex-<version>-<case>.ndjson, by running a real Codex against a
// stand-in model service on this computer (scripts/codex-stand-in-model.ts). No AI is asked, nothing
// is paid, and no sign-in is needed: Codex runs on the stand-in as on a provider of your own.
//
//   pnpm --filter @kinemate/ai contract:codex -- --program <path to codex>
//
// Without Codex installed, `pnpm dlx @openai/codex --version` downloads it once; point --program at
// the program it unpacked. Run it again after a change to the adapter, and commit what it writes.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { RunEvent } from "@kinemate/schema";
import type { Run } from "../src/adapter.ts";
import { programVersion } from "../src/acp/find-program.ts";
import type { RecordedFrame } from "../src/acp/recording.ts";
import { codexTranscriptOf } from "../src/codex/recording.ts";
import { type CodexConnection, startCodexRun } from "../src/codex/run.ts";
import { CONTRACT_WORDS, type ContractCase } from "../src/testing/contract.ts";
import { PYTHON, REPO, writeRunFolder } from "../src/testing/index.ts";
import { message, type StandInScript, startStandIn, toolboxCall } from "./codex-stand-in-model.ts";

const { values } = parseArgs({ args: process.argv.slice(2).filter((arg) => arg !== "--"), options: { program: { type: "string" } } });
if (!values.program) {
  console.error("Use: contract:codex -- --program <path to codex>");
  process.exit(2);
}
const program = path.resolve(values.program);
const found = await programVersion(program, ["--version"], process.env);
if (!found) throw new Error(`${program} doesn't say its version.`);
const OUT = path.join(REPO, "packages", "ai", "test", "codex", "contract");
const SCRATCH = path.join(REPO, ".cache", "codex-contract");
await rm(SCRATCH, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await mkdir(SCRATCH, { recursive: true });

/** The model the recordings ask for. One the stand-in doesn't know would change the tools Codex offers. */
const MODEL = "gpt-6.2-sol";
const SAID = message("msg_1", CONTRACT_WORDS.said);
const SCRIPTS: Partial<Record<ContractCase, StandInScript[]>> = {
  "one turn": [[{ events: SAID }]],
  "two turns": [[{ events: SAID }], [{ events: SAID }]],
  stop: [[{ events: [...message("msg_1", "Looking at the parts."), ...message("msg_2", "The rod sits on")], hang: 7 }]],
  question: [[{ events: toolboxCall("ctc_1", "ask_engineer", CONTRACT_WORDS.question) }, { events: SAID }]],
  failed: [[{ status: 400, body: { error: { type: "invalid_request_error", message: CONTRACT_WORDS.failed } } }]],
  "usage limit": [[{ status: 429, body: { error: { type: "usage_limit_reached", message: "You have hit your usage limit.", plan_type: "plus", resets_in_seconds: 3600 } } }]],
};

const standIn = await startStandIn([]);
const NOTE = `Recorded from a real Codex ${found.version} on a stand-in model service (scripts/codex-contract-transcripts.ts): no AI was asked.`;

/** Records one case, every turn of it, and writes its transcripts. Gives the first turn's frames. */
async function record(scenario: ContractCase, scripts: StandInScript[]): Promise<RecordedFrame[][]> {
  const root = await mkdtemp(path.join(SCRATCH, `${scenario.replace(/ /g, "-")}-`));
  const chat = path.join(root, "chat");
  const yourHome = path.join(root, "your-codex");
  await mkdir(chat, { recursive: true });
  await mkdir(yourHome, { recursive: true });
  await writeFile(path.join(yourHome, "config.toml"), `model_provider = "stand-in"\n\n[model_providers.stand-in]\nname = "Stand-in"\nbase_url = "${standIn.url}"\nwire_api = "responses"\n`);
  const ids = new Map<string, string>();
  const turns: RecordedFrame[][] = [];
  let session: Extract<RunEvent, { type: "session" }> | undefined;
  for (const [at, script] of scripts.entries()) {
    standIn.play(script);
    const folder = await writeRunFolder(await mkdtemp(path.join(root, "run-")));
    const frames: RecordedFrame[] = [];
    const startedAt = performance.now();
    const connection: CodexConnection = { kind: "codex", program, yourHome, account: "provider", onFrame: (direction, frame) => frames.push({ direction, at: performance.now() - startedAt, frame }) };
    let run: Run | undefined;
    const events: RunEvent[] = [];
    run = await startCodexRun(
      {
        python: PYTHON,
        folder,
        work: chat,
        message: at === 0 ? "What moves here?" : "And how far?",
        model: MODEL,
        timeLimitMs: 60_000,
        ...(session && { resume: session.id, ...(session.total && { before: session.total }), fresh: "The chat so far: …" }),
        onEvent(event) {
          events.push(event);
          if (event.type === "question") void run?.answer(event.id, "Up");
          if (scenario === "stop" && event.type === "text") run?.stop();
          if (event.type === "session") session = event;
        },
      },
      connection,
    );
    const end = await run.ended;
    console.log(`${scenario}, turn ${at + 1}: ${end.end}${end.message ? ` (${end.message})` : ""}, ${frames.length} frames`);
    const name = `codex-${found!.version}-${scenario.replace(/ /g, "-")}${at > 0 ? `-${at + 1}` : ""}.ndjson`;
    const header = { provider: "codex", version: found!.version, scenario: `contract: ${scenario}${at > 0 ? `, turn ${at + 1}` : ""}`, note: NOTE };
    await writeFile(path.join(OUT, name), codexTranscriptOf(frames, root, header, folder, ids));
    turns.push(frames);
  }
  return turns;
}

for (const [scenario, scripts] of Object.entries(SCRIPTS) as [ContractCase, StandInScript[]][]) await record(scenario, scripts);
await standIn.close();

// A crash can't be recorded on purpose: it is the one turn, cut after Codex's first words, where Codex ends.
const oneTurn = (await readFile(path.join(OUT, `codex-${found.version}-one-turn.ndjson`), "utf8")).split("\n").filter(Boolean);
const said = oneTurn.findIndex((line) => line.includes('"label":"item/agentMessage/delta"'));
const header = { ...JSON.parse(oneTurn[0] as string), scenario: "contract: crash", note: `${NOTE} Cut from the one turn after Codex's first words, where Codex ends.` };
await writeFile(path.join(OUT, `codex-${found.version}-crash.ndjson`), [JSON.stringify(header), ...oneTurn.slice(1, said + 1), JSON.stringify({ type: "exit", status: 1 })].join("\n") + "\n");
console.log(`Transcripts: ${path.relative(REPO, OUT)}`);
