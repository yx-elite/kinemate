import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RunEvent } from "@kinemate/schema";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import type { Run } from "../adapter.ts";
import { adapterContract } from "../testing/contract.ts";
import { type FakeProgram, PYTHON, writeFakeProgram, writeRunFolder } from "../testing/index.ts";
import { acpAdapter } from "./adapter.ts";
import type { AcpKind } from "./programs.ts";
import { startAcpRun } from "./run.ts";
import { cleanUpTurns, playTurn, programOf } from "./test-helpers.ts";

const CONTRACT = fileURLToPath(new URL("../../test/acp/contract/", import.meta.url));
const transcripts = await readdir(CONTRACT);

/** The contract's transcript of one program for one case, such as antigravity-1.5.25-stop.ndjson. */
function transcriptFor(kind: AcpKind, scenario: string): string {
  const found = transcripts.find((file) => file.startsWith(`${kind}-`) && file.endsWith(`-${scenario.replace(/ /g, "-")}.ndjson`));
  if (!found) throw new Error(`No contract transcript for ${kind}: ${scenario}.`);
  return path.join(CONTRACT, found);
}

const fakes: FakeProgram[] = [];
// Every frame Kinemate sent fit the transcripts. Checked after each test, while the fake's folder is
// still there: the contract deletes its folders when its cases end, and a missing note reads as no mismatch.
afterEach(async () => {
  for (const fake of fakes.splice(0)) expect(await fake.mismatch()).toBeNull();
});

const NAMES: Record<AcpKind, string> = { antigravity: "Antigravity", "gemini-cli": "Gemini CLI", opencode: "OpenCode" };
for (const kind of Object.keys(NAMES) as AcpKind[]) {
  adapterContract(`${NAMES[kind]} (ACP)`, {
    adapter: acpAdapter(kind),
    python: PYTHON,
    optOut: { permission: "Kinora may use only the tool box and the web. The program's own tools are refused without asking, so nothing is asked (see the test below)." },
    async prepare(scenario, { folder, chat }, turn) {
      const answer =
        scenario === "hang at start"
          ? { hang: true }
          : {
              transcript: transcriptFor(kind, turn === 2 ? `${scenario}-2` : scenario),
              workspace: path.dirname(chat),
              ...(scenario === "crash" && { stderr: "Out of memory.\n" }),
            };
      const fake = await writeFakeProgram(folder, kind, [answer]);
      fakes.push(fake);
      return { kind, program: programOf(fake) };
    },
  });
}

describe("an ACP program's own tools", () => {
  afterAll(cleanUpTurns);

  const SESSION = "0b7f3c52-5a1e-4c37-9d3e-2f6a1c0e9b41";
  const meta = { antigravity: { eagerMcpServers: ["kinemate"], systemPrompt: { append: "<any>" } } };
  const opening = [
    { type: "send", label: "initialize", frame: { jsonrpc: "2.0", id: 0, method: "initialize", params: "<any>" } },
    { type: "receive", label: "initialize result", frame: { jsonrpc: "2.0", id: 0, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, _meta: { antigravity: { systemPrompt: { append: true } } } } } } },
    { type: "send", label: "session/new", frame: { jsonrpc: "2.0", id: 1, method: "session/new", params: { cwd: "<any>", mcpServers: "<any>", _meta: meta } } },
    { type: "receive", label: "session/new result", frame: { jsonrpc: "2.0", id: 1, result: { sessionId: SESSION } } },
    { type: "send", label: "session/prompt", frame: { jsonrpc: "2.0", id: 2, method: "session/prompt", params: "<any>" } },
  ];
  const update = (value: object) => ({ type: "receive", label: "session/update", frame: { jsonrpc: "2.0", method: "session/update", params: { sessionId: SESSION, update: value } } });
  const options = [
    { optionId: "allow", name: "Allow", kind: "allow_once" },
    { optionId: "always", name: "Always allow", kind: "allow_always" },
    { optionId: "deny", name: "Deny", kind: "reject_once" },
  ];
  /** A turn that asks once to use `call`, expects `chosen`, and ends. */
  const asking = (call: object, chosen: string) => [
    ...opening,
    update({ sessionUpdate: "tool_call", ...call, status: "pending" }),
    { type: "receive", label: "session/request_permission", frame: { jsonrpc: "2.0", id: "1", method: "session/request_permission", params: { sessionId: SESSION, toolCall: { ...call, status: "pending" }, options } } },
    { type: "send", label: "session/request_permission result", frame: { jsonrpc: "2.0", id: "1", result: { outcome: { outcome: "selected", optionId: chosen } } } },
    update({ sessionUpdate: "tool_call_update", ...call, status: chosen === "deny" ? "failed" : "completed" }),
    { type: "receive", label: "session/prompt result", frame: { jsonrpc: "2.0", id: 2, result: { stopReason: "end_turn" } } },
  ];

  async function play(entries: object[], ask: boolean, onEvent?: (event: RunEvent, run: Run) => void) {
    const { events, end, fake } = await playTurn("antigravity", entries, { ask }, onEvent);
    expect(await fake.mismatch()).toBeNull();
    expect(await fake.used()).toEqual({ used: entries.length, total: entries.length });
    return { events, end };
  }

  it("are refused without asking the engineer, even with Ask first", async () => {
    const shell = { toolCallId: "call-1", name: "run_command", title: "Run ls", kind: "execute", rawInput: { CommandLine: "ls" } };
    const { events, end } = await play(asking(shell, "deny"), true);
    expect(end.end).toBe("done");
    expect(events.some((event) => event.type === "permission")).toBe(false);
  });

  it("are refused when they say they edit, whatever their name", async () => {
    const edit = { toolCallId: "call-1", name: "mcp_kinemate_overview", title: "Run mcp_kinemate_overview", kind: "edit", rawInput: {} };
    const { events } = await play(asking(edit, "deny"), false);
    expect(events.some((event) => event.type === "permission")).toBe(false);
  });

  it("leave the tool box to run without asking, never always", async () => {
    const overview = { toolCallId: "call-1", name: "mcp_kinemate_overview", title: "Run mcp_kinemate_overview", kind: "other", rawInput: { toolSummary: "Machine overview" } };
    const { events } = await play(asking(overview, "allow"), false);
    expect(events.some((event) => event.type === "permission")).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: "tool-end", failed: false }));
  });

  it("leave the tool box refused when the program offers only always", async () => {
    const overview = { toolCallId: "call-1", name: "mcp_kinemate_overview", title: "Run mcp_kinemate_overview", kind: "other", rawInput: {} };
    const turn = asking(overview, "deny");
    const permission = turn.find((entry) => entry.label === "session/request_permission") as { frame: { params: { options: object[] } } };
    permission.frame.params.options = options.filter((option) => option.kind !== "allow_once");
    const { events } = await play(turn, false);
    expect(events.some((event) => event.type === "permission")).toBe(false);
  });

  it("ask the engineer first for the tool box's tools with Ask first", async () => {
    const overview = { toolCallId: "call-1", name: "mcp_kinemate_overview", title: "Run mcp_kinemate_overview", kind: "other", rawInput: { toolSummary: "Machine overview" } };
    const { events } = await play(asking(overview, "allow"), true, (event, run) => event.type === "permission" && run.permit(event.id, true));
    expect(events).toContainEqual(expect.objectContaining({ type: "permission", words: expect.any(String) }));
    expect(events).toContainEqual(expect.objectContaining({ type: "permitted", allow: true }));
  });
});

it("never starts the program when Stop comes before it started", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "km-acp-early-stop-"));
  try {
    const folder = path.join(root, "run");
    await mkdir(folder, { recursive: true });
    await writeRunFolder(folder);
    const fake = await writeFakeProgram(root, "program", [{ hang: true }]);
    const run = await startAcpRun({ python: PYTHON, folder, message: "What moves here?", model: "", timeLimitMs: 60_000, onEvent: () => {} }, { kind: "gemini-cli", program: programOf(fake) });
    run.stop();
    expect((await run.ended).end).toBe("stopped");
    // Long enough for a program started anyway to write down its start.
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await fake.calls()).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
