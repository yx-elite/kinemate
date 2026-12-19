// Writes the transcripts the ACP adapter's contract plays for Antigravity (src/acp/contract.test.ts):
// one per case, as packages/ai/test/acp/contract/<program>-<version>-<case>.ndjson.
//
//   pnpm --filter @kinemate/ai contract:acp
//
// Antigravity's opening frames come from its real recordings beside them, and the rest follows them.
// OpenCode's and Gemini CLI's are recorded from the real programs instead
// (scripts/acp-stand-in-transcripts.ts). Run it again after a change here, and commit what it writes.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ContractCase } from "../src/testing/contract.ts";
import { CONTRACT_WORDS } from "../src/testing/contract.ts";
import { SHARED_CHAT, type ToolboxCall } from "../src/testing/shared-chat.ts";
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
  /**
   * A call of the tool box, as it makes it: before the tool runs (a permission maybe), and after,
   * with the tool box's answer `answer`. `at` counts the calls of a turn from 0, and `summary` is
   * what the model said the call is for.
   */
  call(session: string, call: ToolboxCall, at: number, summary: string, answer: string): { before: TranscriptEntry[]; after: TranscriptEntry[] };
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
    call(id, { name, args }, at, summary, answer) {
      // agy asks before every call of an MCP tool, each time with the next id of its own.
      const call = { toolCallId: `call_160479864493835400${20 + at}`, name: `mcp_kinemate_${name}`, args: { ...args, toolSummary: summary }, kind: "other", title: `Run mcp_kinemate_${name}`, rawInput: { ...args, toolSummary: summary } };
      const asking = String(at + 1);
      return {
        before: [
          update(id, { sessionUpdate: "tool_call", ...call, status: "in_progress" }),
          update(id, { sessionUpdate: "tool_call_update", ...call, status: "pending" }),
          receive("session/request_permission", { method: "session/request_permission", params: { sessionId: id, toolCall: { sessionUpdate: "tool_call", ...call, status: "pending" }, options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }, { optionId: "deny", name: "Deny", kind: "reject_once" }] }, id: asking }),
          send("session/request_permission result", { id: asking, result: { outcome: { outcome: "selected", optionId: "allow" } } }),
          update(id, { sessionUpdate: "tool_call_update", ...call, status: "in_progress" }),
        ],
        after: [update(id, { sessionUpdate: "tool_call_update", ...call, status: "completed", rawOutput: answer, content: [{ type: "content", content: { type: "text", text: answer } }] })],
      };
    },
    usage: { updates: [{ sessionUpdate: "usage_update", used: 30999, size: 1048576 }], answer: { usage: { inputTokens: 2400, outputTokens: 180, cachedReadTokens: 28000, cachedWriteTokens: 0, thoughtTokens: 120, totalTokens: 30580 } } },
    failed: () => notice(CONTRACT_WORDS.failed),
    limit: () => notice("You have exhausted your quota on this model. Your quota will reset after 2h 14m."),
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
  /** Each call of `calls`, run by the tool box in between, as `tool` lines. */
  const calls = (list: readonly ToolboxCall[], summaries: readonly string[], answers: readonly string[]) =>
    list.flatMap((call, at) => {
      const { before, after } = d.call(s, call, at, summaries[at] ?? "", answers[at] ?? "");
      return [...before, { type: "tool", label: call.name, name: call.name, args: call.args } as TranscriptEntry, ...after];
    });
  const cases: Record<Exclude<ContractCase, "permission" | "hang at start">, TranscriptEntry[]> = {
    "one turn": turn(true),
    "two turns": turn(true),
    // It says something and thinks on, until Kinemate asks it to stop.
    stop: [...opening(true), prompt, text(s, "Looking at the stopper."), text(s, "The rod sits in a body.", "agent_thought_chunk"), send("session/cancel", { method: "session/cancel", params: { sessionId: s } }), ...end("cancelled")],
    question: [...opening(true), prompt, ...calls([{ name: "ask_engineer", args: ASK }], ["Ask which way it moves"], ['{"answer": "Up"}']), text(s, "It moves up."), ...end()],
    failed: [...opening(true), prompt, ...d.failed(s)],
    "usage limit": [...opening(true), prompt, ...d.limit(s)],
    crash: [...opening(true), prompt, text(s, "Looking at the stopper."), text(s, "The rod sits in a body.", "agent_thought_chunk"), { type: "exit", status: 1 }],
    "shared chat": [
      ...opening(true),
      prompt,
      ...calls(SHARED_CHAT.calls, ["Machine overview", "Find the stoppers", "Ask which way the stoppers move", "Hand in what moves"], ["Test Conveyor TC-3000 …", "Stopper Unit (SUB) …", '{"answer": "Up"}', "Proposal accepted."]),
      text(s, SHARED_CHAT.said.slice(0, 10)),
      text(s, SHARED_CHAT.said.slice(10)),
      ...end(),
    ],
  };
  return { ...cases, "two turns-2": turn(false) };
}

await mkdir(OUT, { recursive: true });
for (const dialect of [await antigravity()]) {
  for (const [scenario, entries] of Object.entries(transcripts(dialect))) {
    const header: TranscriptHeader = { type: "transcript", provider: dialect.kind, protocol: "acp", version: dialect.version, scenario: `contract: ${scenario}`, note: `${dialect.note} Written by scripts/acp-contract-transcripts.ts.` };
    const file = path.join(OUT, `${dialect.kind}-${dialect.version}-${scenario.replace(/ /g, "-")}.ndjson`);
    await writeFile(file, `${[header, ...entries].map((line) => JSON.stringify(line)).join("\n")}\n`);
  }
}
console.log(`Written to ${path.relative(process.cwd(), OUT)}`);
