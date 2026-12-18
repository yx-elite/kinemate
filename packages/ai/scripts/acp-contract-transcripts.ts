// Writes the transcripts the ACP adapter's contract plays (src/acp/contract.test.ts): one per program
// and case, as packages/ai/test/acp/contract/<program>-<version>-<case>.ndjson.
//
//   pnpm --filter @kinemate/ai contract:acp
//
// Antigravity's opening frames come from its real recordings beside them. Gemini CLI and OpenCode
// were not run for real: their frames follow the ACP schema and the frames recorded in other open
// source projects (see LICENSE-NOTICE). Run it again after a change here, and commit what it writes.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ContractCase } from "../src/testing/contract.ts";
import { CONTRACT_WORDS } from "../src/testing/contract.ts";
import type { TranscriptEntry, TranscriptHeader } from "../src/testing/transcript.ts";

const HERE = fileURLToPath(new URL("../test/acp/", import.meta.url));
const OUT = path.join(HERE, "contract");

/** The frames a contract run sends: the tool box as Kinemate names it, in a run folder under the test's folder. */
const SERVER = { name: "kinemate", command: "<any>", args: ["-m", "kinemate_toolbox", "<workspace><any>"], env: [{ name: "PYTHONUTF8", value: "1" }] };
const CWD = "<workspace><any>chat";
const INITIALIZE = { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: "kinemate", title: "Kinemate", version: "<any>" } };
const ASK = { question: CONTRACT_WORDS.question.question, options: CONTRACT_WORDS.question.options };
const [SAID_START, SAID_END] = [CONTRACT_WORDS.said.slice(0, 10), CONTRACT_WORDS.said.slice(10)];

const send = (label: string, frame: unknown): TranscriptEntry => ({ type: "send", label, frame: { jsonrpc: "2.0", ...(frame as object) } });
const receive = (label: string, frame: unknown, afterMs = 5): TranscriptEntry => ({ type: "receive", label, frame: { jsonrpc: "2.0", ...(frame as object) }, afterMs });
const result = (label: string, id: number | string, value: unknown) => receive(`${label} result`, { id, result: value });
const error = (label: string, id: number, value: unknown) => receive(`${label} error`, { id, error: value });

/** How one program talks, as far as the contract needs it. */
type Dialect = {
  kind: string;
  version: string;
  note: string;
  session: string;
  initialized: unknown;
  /** `_meta` Kinemate sends with a new session, and when it goes on from one. */
  meta?: { fresh: unknown; again: unknown };
  made: unknown;
  /** How it goes on from a session, the chat it plays back first (for `session/load`), and its answer. */
  goOn: { method: "session/resume" | "session/load"; replay: unknown[]; answer: unknown };
  /** The tool box's `ask_engineer`, as it calls it: before the tool runs (a permission maybe), and after. */
  ask(session: string): { before: TranscriptEntry[]; after: TranscriptEntry[] };
  /** The updates before its answer to the prompt, and the answer. */
  usage: { updates: unknown[]; answer: Record<string, unknown> };
  /** How a turn fails, and how it ends at its usage limit. */
  failed(session: string): TranscriptEntry[];
  limit(session: string): TranscriptEntry[];
};

const update = (session: string, value: Record<string, unknown>) => receive(`session/update ${String(value.sessionUpdate)}`, { method: "session/update", params: { sessionId: session, update: value } });
const text = (session: string, words: string, kind = "agent_message_chunk") => update(session, { sessionUpdate: kind, content: { type: "text", text: words } });

/** The frame of a recorded transcript with `label`. */
async function recorded(file: string, label: string): Promise<Record<string, unknown>> {
  const lines = (await readFile(path.join(HERE, file), "utf8")).split("\n").filter(Boolean);
  const found = lines.map((line) => JSON.parse(line) as { label?: string; frame?: Record<string, unknown> }).find((entry) => entry.label === label);
  if (!found?.frame) throw new Error(`${file} has no "${label}".`);
  return found.frame;
}

async function antigravity(): Promise<Dialect> {
  const session = "0b7f3c52-5a1e-4c37-9d3e-2f6a1c0e9b41";
  const initialized = (await recorded("antigravity-1.5.25-stop.ndjson", "initialize result")).result;
  const made = { ...((await recorded("antigravity-1.5.25-stop.ndjson", "session/new result")).result as object), sessionId: session };
  const resumed = { ...((await recorded("antigravity-1.5.25-resume.ndjson", "session/resume result")).result as object), sessionId: session };
  const call = { toolCallId: "call_16047986449383540020", name: "mcp_kinemate_ask_engineer", args: { ...ASK, toolSummary: "Ask which way it moves" }, kind: "other", title: "Run mcp_kinemate_ask_engineer", rawInput: { ...ASK, toolSummary: "Ask which way it moves" } };
  const notice = (words: string) => [text(session, `\n⚠ ${words}`), result("session/prompt", 2, { stopReason: "end_turn" })];
  return {
    kind: "antigravity",
    version: "1.5.25",
    note: "Its opening frames are from the real recordings of Antigravity 1.5.25 beside this folder; the rest follows them.",
    session,
    initialized,
    meta: { fresh: { antigravity: { eagerMcpServers: ["kinemate"], systemPrompt: { append: "<any>" } } }, again: { antigravity: { eagerMcpServers: ["kinemate"] } } },
    made,
    goOn: { method: "session/resume", replay: [], answer: resumed },
    ask: (id) => ({
      before: [
        update(id, { sessionUpdate: "tool_call", ...call, status: "in_progress" }),
        update(id, { sessionUpdate: "tool_call_update", ...call, status: "pending" }),
        receive("session/request_permission", { method: "session/request_permission", params: { sessionId: id, toolCall: { sessionUpdate: "tool_call", ...call, status: "pending" }, options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }, { optionId: "deny", name: "Deny", kind: "reject_once" }] }, id: "1" }),
        send("session/request_permission result", { id: "1", result: { outcome: { outcome: "selected", optionId: "allow" } } }),
        update(id, { sessionUpdate: "tool_call_update", ...call, status: "in_progress" }),
      ],
      after: [update(id, { sessionUpdate: "tool_call_update", ...call, status: "completed", rawOutput: '{"answer": "Up"}', content: [{ type: "content", content: { type: "text", text: '{"answer": "Up"}' } }] })],
    }),
    usage: { updates: [{ sessionUpdate: "usage_update", used: 30999, size: 1048576 }], answer: { usage: { inputTokens: 2400, outputTokens: 180, cachedReadTokens: 28000, cachedWriteTokens: 0, thoughtTokens: 120, totalTokens: 30580 } } },
    failed: () => notice(CONTRACT_WORDS.failed),
    limit: () => notice("You have exhausted your quota on this model. Your quota will reset after 2h 14m."),
  };
}

function geminiCli(): Dialect {
  const session = "5d1c2b9e-7a43-4f0e-b8d2-6c9a0e3f1a27";
  const toolCallId = "mcp_kinemate_ask_engineer-1781817126354";
  const title = "ask_engineer (kinemate MCP Server)";
  return {
    kind: "gemini-cli",
    version: "0.68.0",
    note: "Not recorded from a real Gemini CLI: made from the ACP schema and Gemini CLI's own ACP code, for the version named.",
    session,
    initialized: {
      protocolVersion: 1,
      authMethods: [
        { id: "oauth-personal", name: "Log in with Google", description: null },
        { id: "gemini-api-key", name: "Use Gemini API key", description: "Requires setting the `GEMINI_API_KEY` environment variable" },
        { id: "vertex-ai", name: "Vertex AI", description: null },
      ],
      agentCapabilities: { loadSession: true, promptCapabilities: { image: true, audio: true, embeddedContext: true }, mcpCapabilities: { http: true, sse: true } },
    },
    made: { sessionId: session, modes: { availableModes: [{ id: "default", name: "Default", description: "Prompts for approval" }], currentModeId: "default" } },
    goOn: {
      method: "session/load",
      replay: [
        { sessionUpdate: "user_message_chunk", content: { type: "text", text: "What moves here?" } },
        { sessionUpdate: "agent_message_chunk", content: { type: "text", text: CONTRACT_WORDS.said } },
      ],
      answer: { modes: { availableModes: [{ id: "default", name: "Default", description: "Prompts for approval" }], currentModeId: "default" } },
    },
    ask: (id) => ({
      before: [
        receive("session/request_permission", {
          id: 0,
          method: "session/request_permission",
          params: {
            sessionId: id,
            options: [
              { optionId: "proceed_always_server", name: "Always allow all tools from server kinemate", kind: "allow_always" },
              { optionId: "proceed_always_tool", name: "Always allow ask_engineer from server kinemate", kind: "allow_always" },
              { optionId: "proceed_once", name: "Allow", kind: "allow_once" },
              { optionId: "cancel", name: "Reject", kind: "reject_once" },
            ],
            toolCall: { toolCallId, status: "pending", title, content: [], locations: [], kind: "other" },
          },
        }),
        send("session/request_permission result", { id: 0, result: { outcome: { outcome: "selected", optionId: "proceed_once" } } }),
        update(id, { sessionUpdate: "tool_call", toolCallId, status: "in_progress", title, content: [], locations: [], kind: "other" }),
      ],
      after: [update(id, { sessionUpdate: "tool_call_update", toolCallId, status: "completed", content: [{ type: "content", content: { type: "text", text: '{"answer": "Up"}' } }] })],
    }),
    usage: { updates: [], answer: {} },
    // A failed call to the model's service carries its HTTP status as the error code.
    failed: () => [error("session/prompt", 2, { code: 400, message: CONTRACT_WORDS.failed })],
    limit: () => [error("session/prompt", 2, { code: 429, message: "You have exhausted your capacity on this model. Your quota will reset after 2h14m." })],
  };
}

function opencode(): Dialect {
  const session = "ses_14af70943001KmContract01";
  const toolCallId = "call_54ffbe02d04b4842a2494b02";
  const options = [
    { id: "model", name: "Model", category: "model", type: "select", currentValue: "opencode/big-pickle", options: [{ value: "opencode/beam-free", name: "opencode/Beam Free" }, { value: "opencode/big-pickle", name: "opencode/Big Pickle" }] },
    { id: "effort", name: "Effort", category: "thought_level", type: "select", currentValue: "default", options: [{ value: "default", name: "Default" }, { value: "low", name: "Low" }, { value: "high", name: "High" }] },
    { id: "mode", name: "Mode", category: "mode", type: "select", currentValue: "build", options: [{ value: "build", name: "build" }, { value: "plan", name: "plan" }] },
  ];
  const tool = { toolCallId, name: "kinemate_ask_engineer", title: "kinemate_ask_engineer", kind: "other", locations: [] };
  const failure = (message: string) => [error("session/prompt", 2, { code: -32603, message: `Internal error: ${message}`, data: { service: "session", errorName: "APIError" } })];
  return {
    kind: "opencode",
    version: "2.0.21",
    note: "Not recorded from a real OpenCode: made from the ACP schema and frames recorded from OpenCode 2.0 in another open source project (see LICENSE-NOTICE).",
    session,
    initialized: {
      protocolVersion: 1,
      agentCapabilities: { loadSession: true, mcpCapabilities: { http: true, sse: true }, promptCapabilities: { embeddedContext: true, image: true }, sessionCapabilities: { close: {}, fork: {}, list: {}, resume: {} } },
      authMethods: [{ id: "opencode-login", name: "Login with opencode", description: "Run `opencode auth login` in the terminal" }],
      agentInfo: { name: "OpenCode", version: "2.0.21" },
    },
    made: { sessionId: session, configOptions: options },
    goOn: {
      method: "session/load",
      replay: [
        { sessionUpdate: "user_message_chunk", content: { type: "text", text: "What moves here?" } },
        { sessionUpdate: "agent_message_chunk", messageId: "msg_14af77369001wSHXSP8Cuz3Hym", content: { type: "text", text: CONTRACT_WORDS.said } },
      ],
      answer: { configOptions: options },
    },
    // It runs MCP tools without asking. It tells of a call first with no input, then with it.
    ask: (id) => ({
      before: [update(id, { sessionUpdate: "tool_call", ...tool, status: "pending", rawInput: {} }), update(id, { sessionUpdate: "tool_call_update", ...tool, status: "in_progress", rawInput: ASK })],
      after: [update(id, { sessionUpdate: "tool_call_update", toolCallId, status: "completed", locations: [], content: [{ type: "content", content: { type: "text", text: '{"answer": "Up"}' } }], rawOutput: { output: '{"answer": "Up"}', metadata: { truncated: false } } })],
    }),
    usage: {
      updates: [{ sessionUpdate: "usage_update", used: 11941, size: 200000, cost: { amount: 0.0123, currency: "USD" } }],
      answer: { usage: { inputTokens: 7667, outputTokens: 31, totalTokens: 23856, thoughtTokens: 30, cachedReadTokens: 16128 }, _meta: {} },
    },
    failed: () => failure(CONTRACT_WORDS.failed),
    limit: () => failure("You exceeded your current quota, please check your plan and billing details."),
  };
}

/** Every transcript of one program: the contract's cases, the second turn of "two turns" apart. */
function transcripts(d: Dialect): Record<string, TranscriptEntry[]> {
  const s = d.session;
  const opening = (fresh: boolean): TranscriptEntry[] => {
    const start = [send("initialize", { id: 0, method: "initialize", params: INITIALIZE }), result("initialize", 0, d.initialized)];
    const meta = d.meta && { _meta: fresh ? d.meta.fresh : d.meta.again };
    if (fresh) return [...start, send("session/new", { id: 1, method: "session/new", params: { cwd: CWD, mcpServers: [SERVER], ...meta } }), result("session/new", 1, d.made)];
    return [...start, send(d.goOn.method, { id: 1, method: d.goOn.method, params: { sessionId: s, cwd: CWD, mcpServers: [SERVER], ...meta } }), ...d.goOn.replay.map((value) => update(s, value as Record<string, unknown>)), result(d.goOn.method, 1, d.goOn.answer)];
  };
  const prompt = send("session/prompt", { id: 2, method: "session/prompt", params: { sessionId: s, prompt: "<any>" } });
  const said = [text(s, SAID_START), text(s, SAID_END)];
  const end = (stopReason = "end_turn") => [...d.usage.updates.map((value) => update(s, value as Record<string, unknown>)), result("session/prompt", 2, { stopReason, ...d.usage.answer })];
  const turn = (fresh: boolean) => [...opening(fresh), prompt, ...said, ...end()];
  const asked = d.ask(s);
  const cases: Record<Exclude<ContractCase, "permission" | "hang at start">, TranscriptEntry[]> = {
    "one turn": turn(true),
    "two turns": turn(true),
    // It says something and thinks on, until Kinemate asks it to stop.
    stop: [...opening(true), prompt, text(s, "Looking at the stopper."), text(s, "The rod sits in a body.", "agent_thought_chunk"), send("session/cancel", { method: "session/cancel", params: { sessionId: s } }), ...end("cancelled")],
    question: [...opening(true), prompt, ...asked.before, { type: "tool", label: "ask_engineer", name: "ask_engineer", args: ASK }, ...asked.after, text(s, "It moves up."), ...end()],
    failed: [...opening(true), prompt, ...d.failed(s)],
    "usage limit": [...opening(true), prompt, ...d.limit(s)],
    crash: [...opening(true), prompt, text(s, "Looking at the stopper."), text(s, "The rod sits in a body.", "agent_thought_chunk"), { type: "exit", status: 1 }],
  };
  return { ...cases, "two turns-2": turn(false) };
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
for (const dialect of [await antigravity(), geminiCli(), opencode()]) {
  for (const [scenario, entries] of Object.entries(transcripts(dialect))) {
    const header: TranscriptHeader = { type: "transcript", provider: dialect.kind, protocol: "acp", version: dialect.version, scenario: `contract: ${scenario}`, note: `${dialect.note} Written by scripts/acp-contract-transcripts.ts.` };
    const file = path.join(OUT, `${dialect.kind}-${dialect.version}-${scenario.replace(/ /g, "-")}.ndjson`);
    await writeFile(file, `${[header, ...entries].map((line) => JSON.stringify(line)).join("\n")}\n`);
  }
}
console.log(`Written to ${path.relative(process.cwd(), OUT)}`);
