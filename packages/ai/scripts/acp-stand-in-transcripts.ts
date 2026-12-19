// Writes the transcripts the ACP adapter's contract plays for OpenCode and Gemini CLI
// (src/acp/contract.test.ts), as packages/ai/test/acp/contract/<program>-<version>-<case>.ndjson, by
// running the real program against a stand-in model service on this computer
// (scripts/stand-in-model.ts). No AI is asked, nothing is paid, and no sign-in is needed: the program
// gets settings folders of its own, which point it at the stand-in, and yours are left alone.
//
//   pnpm --filter @kinemate/ai contract:acp-stand-in -- --kind opencode --program <path to opencode>
//   pnpm --filter @kinemate/ai contract:acp-stand-in -- --kind gemini-cli --program <path to gemini>
//
// `pnpm dlx opencode-ai --version` or `pnpm dlx @google/gemini-cli --version` downloads a program once.
// Run it again after a change to the adapter, and commit what it writes.
import path from "node:path";
import { ACP_PROGRAMS, type AcpKind } from "../src/acp/programs.ts";
import { acpToolCalls, transcriptOf } from "../src/acp/recording.ts";
import { type AcpConnection, startAcpRun } from "../src/acp/run.ts";
import { CONTRACT_WORDS, type ContractCase } from "../src/testing/contract.ts";
import { SHARED_CHAT, type ToolboxCall } from "../src/testing/shared-chat.ts";
import { programFromArgs, recordContract } from "./contract-recorder.ts";
import { chatMessage, chatToolCalls, geminiMessage, geminiToolCalls, OPENCODE_STAND_IN, type StandInApi, type StandInScript, yourSettings } from "./stand-in-model.ts";

const use = "contract:acp-stand-in -- --kind opencode|gemini-cli --program <path>";
const { program, version, args } = await programFromArgs(use);
const kind = args.kind as AcpKind;
if (kind !== "opencode" && kind !== "gemini-cli") {
  console.error(`Use: ${use}`);
  process.exit(2);
}

/** How the model talks on each program's service, and what it says for each case. `call` calls one tool box tool. */
type Speech = { api: StandInApi; model: string; said(words: string): Record<string, unknown>[]; thought: Record<string, unknown>; ask: Record<string, unknown>[]; call(call: ToolboxCall, at: number): Record<string, unknown>[]; failed: StandInScript[number]; limit: StandInScript[number] };

const SPEECH: Record<"opencode" | "gemini-cli", Speech> = {
  opencode: {
    api: "chat",
    model: OPENCODE_STAND_IN,
    said: chatMessage,
    thought: { choices: [{ index: 0, delta: { reasoning_content: "The rod sits in a body." }, finish_reason: null }] },
    ask: chatToolCalls([{ id: "call_1", name: "kinemate_ask_engineer", args: CONTRACT_WORDS.question }]),
    call: ({ name, args }, at) => chatToolCalls([{ id: `call_${at + 1}`, name: `kinemate_${name}`, args }]),
    failed: { status: 400, body: { error: { type: "invalid_request_error", message: CONTRACT_WORDS.failed } } },
    limit: { status: 403, body: { error: { type: "insufficient_quota", code: "insufficient_quota", message: "You exceeded your current quota, please check your plan and billing details." } } },
  },
  "gemini-cli": {
    api: "gemini",
    model: "gemini-2.5-flash",
    said: geminiMessage,
    thought: { candidates: [{ index: 0, content: { role: "model", parts: [{ text: "The rod sits in a body.", thought: true }] } }] },
    ask: geminiToolCalls([{ name: "mcp_kinemate_ask_engineer", args: CONTRACT_WORDS.question }]),
    call: ({ name, args }) => geminiToolCalls([{ name: `mcp_kinemate_${name}`, args }]),
    failed: { status: 400, body: { error: { code: 400, status: "INVALID_ARGUMENT", message: CONTRACT_WORDS.failed } } },
    limit: { status: 429, body: { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "You exceeded your current quota, please check your plan and billing details." } } },
  },
};
const speech = SPEECH[kind];
const said = speech.said(CONTRACT_WORDS.said);
const scripts: Partial<Record<ContractCase, StandInScript[]>> = {
  "one turn": [[{ events: said }]],
  "two turns": [[{ events: said }], [{ events: said }]],
  // It says something and thinks on, until Kinemate asks it to stop: the thinking sends the words on.
  stop: [[{ events: [...speech.said("Looking at the parts."), speech.thought], hang: 3 }]],
  question: [[{ events: speech.ask }, { events: said }]],
  "shared chat": [[...SHARED_CHAT.calls.map((call, at) => ({ events: speech.call(call, at) })), { events: speech.said(SHARED_CHAT.said) }]],
  failed: [[speech.failed]],
  "usage limit": [[speech.limit]],
};

/** The input of each tool box tool the stand-in calls. */
const ASKED: Record<string, Record<string, unknown>> = { ask_engineer: CONTRACT_WORDS.question };

await recordContract<AcpConnection>({
  provider: kind,
  version,
  folder: "acp",
  api: speech.api,
  model: speech.model,
  scripts,
  prepare: (root, url) => yourSettings(kind, path.join(root, "home"), url),
  connect: (_root, onFrame) => ({ kind, program, onFrame }),
  start: startAcpRun,
  transcript(frames, root, header, folder, ids) {
    // Gemini CLI tells no tool's input over ACP: the fake program then hands the tool box what the stand-in asked for.
    const called = acpToolCalls(ACP_PROGRAMS[kind]);
    const toolCall = (frame: Record<string, unknown>) => {
      const call = called(frame);
      return call && Object.keys(call.args).length === 0 ? { ...call, args: ASKED[call.name] ?? {} } : call;
    };
    return transcriptOf(frames, root, header, folder, { ids, toolCall });
  },
  firstWords: "session/update agent_message_chunk",
  only: args.scenario as string | undefined,
});
