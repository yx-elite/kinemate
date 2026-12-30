import { describe, expect, it } from "vitest";
import { ANTIGRAVITY, GEMINI_CLI, OPENCODE } from "./programs.ts";
import { AcpReader, answeredBy, titleInput, tokensOf, toolNameOf, toolOf, toolOfCall } from "./reader.ts";

describe("the tool a call uses", () => {
  it("is the tool box's by each program's own name for it", () => {
    expect(toolOf(ANTIGRAVITY, "mcp_kinemate_overview")).toEqual({ name: "overview", kind: "toolbox" });
    expect(toolOf(GEMINI_CLI, "kinemate__overview")).toEqual({ name: "overview", kind: "toolbox" });
    expect(toolOf(GEMINI_CLI, "overview")).toEqual({ name: "overview", kind: "toolbox" });
    expect(toolOf(OPENCODE, "kinemate_overview")).toEqual({ name: "overview", kind: "toolbox" });
  });

  it("is the web's by Kinemate's names, and any other is the program's own", () => {
    expect(toolOf(ANTIGRAVITY, "search_web")).toEqual({ name: "web_search", kind: "web" });
    expect(toolOf(OPENCODE, "webfetch")).toEqual({ name: "web_fetch", kind: "web" });
    expect(toolOf(ANTIGRAVITY, "run_command")).toEqual({ name: "run_command", kind: "other" });
    expect(toolOf(ANTIGRAVITY, "mcp_kinemate_not_a_tool")).toMatchObject({ kind: "other" });
  });

  it("is found in the name, the title or the call's id", () => {
    expect(toolNameOf(ANTIGRAVITY, { name: "mcp_kinemate_overview", title: "Run mcp_kinemate_overview" })).toBe("mcp_kinemate_overview");
    expect(toolNameOf(ANTIGRAVITY, { title: "Run mcp_kinemate_overview" })).toBe("mcp_kinemate_overview");
    expect(toolNameOf(GEMINI_CLI, { toolCallId: "mcp_kinemate_ask_engineer-1781817126354", title: "ask_engineer (kinemate MCP Server)" })).toBe("mcp_kinemate_ask_engineer");
    expect(toolNameOf(OPENCODE, { title: "printf hello" })).toBe("printf hello");
  });

  it("is found in Gemini CLI 0.74's ids, titles and the server it names when it asks", () => {
    expect(toolNameOf(GEMINI_CLI, { toolCallId: "mcp_kinemate_overview__mcp_kinemate_overview_1797594613072_0", title: "overview (kinemate MCP Server)" })).toBe("mcp_kinemate_overview");
    expect(toolNameOf(GEMINI_CLI, { toolCallId: "x_1", title: "ask_engineer(question: Which way?)" })).toBe("ask_engineer");
    expect(toolNameOf(GEMINI_CLI, { toolCallId: "x_2", title: "Ask", _meta: { "gemini-cli": { mcp: { server_name: "kinemate", tool_name: "overview" } } } })).toBe("mcp_kinemate_overview");
    expect(toolOf(GEMINI_CLI, toolNameOf(GEMINI_CLI, { toolCallId: "read_file_1", title: "read_file(absolute_path: /etc)" }))).toMatchObject({ kind: "other" });
  });

  it("is the call's name alone when it gives one, whatever its title says", () => {
    expect(toolOfCall(ANTIGRAVITY, { name: "browser_subagent", title: "Run mcp_kinemate_overview", kind: "other" })).toEqual({ name: "browser_subagent", kind: "other" });
  });

  it("is the program's own when the call says it touches this computer, whatever its name", () => {
    expect(toolOfCall(ANTIGRAVITY, { name: "mcp_kinemate_overview", kind: "edit" })).toMatchObject({ kind: "other" });
    expect(toolOfCall(ANTIGRAVITY, { name: "mcp_kinemate_overview", kind: "other" })).toMatchObject({ kind: "toolbox" });
    expect(toolOfCall(ANTIGRAVITY, { name: "search_web", kind: "search" })).toMatchObject({ kind: "web" });
  });
});

describe("the input in a title, as Gemini CLI tells a call", () => {
  it("reads each name and value, lists and numbers, and paths with brackets in them", () => {
    expect(titleInput("search_parts(text: Stopper)")).toEqual({ text: "Stopper" });
    expect(titleInput("list_children(path: Line/Stopper Unit (SUB):1)")).toEqual({ path: "Line/Stopper Unit (SUB):1" });
    expect(titleInput("parts_in_region(low: [0, -10.5, 0], high: [100, 20, 30])")).toEqual({ low: [0, -10.5, 0], high: [100, 20, 30] });
    expect(titleInput("ask_engineer(question: Which way does it move?, options: [Up, Down])")).toEqual({ question: "Which way does it move?", options: ["Up", "Down"] });
  });

  it("gives none for a title without input, or one it can't read", () => {
    expect(titleInput("overview()")).toBeUndefined();
    expect(titleInput("Run mcp_kinemate_overview")).toBeUndefined();
    expect(titleInput("ask_engineer(question: Up, or down?)")).toBeUndefined();
    expect(titleInput(undefined)).toBeUndefined();
  });
});

describe("tokens", () => {
  it("count thinking inside the output when the total says it is apart", () => {
    // OpenCode: the total adds the thinking to the parts.
    expect(tokensOf({ inputTokens: 7667, outputTokens: 31, thoughtTokens: 30, cachedReadTokens: 16128, totalTokens: 23856 })).toEqual({ in: 7667, out: 61, cacheRead: 16128, cacheWrite: 0 });
    // agy: its output has the thinking in it already.
    expect(tokensOf({ inputTokens: 3218, outputTokens: 253, cachedReadTokens: 104570, cachedWriteTokens: 0, thoughtTokens: 155, totalTokens: 108041 })).toEqual({ in: 3218, out: 253, cacheRead: 104570, cacheWrite: 0 });
    // Gemini CLI 0.74.1: the input holds the cache reads, and neither the output nor the total the thinking.
    expect(tokensOf({ inputTokens: 1200, outputTokens: 60, cachedReadTokens: 800, thoughtTokens: 30, totalTokens: 1260 }, GEMINI_CLI.geminiCounts)).toEqual({ in: 400, out: 90, cacheRead: 800, cacheWrite: 0 });
    expect(tokensOf({ inputTokens: 1200, outputTokens: 60, thoughtTokens: 30, totalTokens: 1260 }, GEMINI_CLI.geminiCounts)).toEqual({ in: 1200, out: 90, cacheRead: 0, cacheWrite: 0 });
  });
});

describe("the reader", () => {
  const update = (text: string) => ({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } });

  it("joins a message's pieces, and sends it whole once something else happens", () => {
    const reader = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
    expect(reader.read(update("A stopper "))).toEqual([]);
    expect(reader.read(update("rises."))).toEqual([]);
    expect(reader.read({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "…" } })).toEqual([{ type: "text", text: "A stopper rises." }]);
  });

  it("knows a program at work from one that only shows it is still there", () => {
    const reader = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
    for (const update of [
      { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "A stopper " } },
      { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "The rod" } },
      { sessionUpdate: "tool_call", toolCallId: "call_1", status: "pending" },
      { sessionUpdate: "tool_call_update", toolCallId: "call_1", status: "pending", rawInput: { proposal: "{" } },
    ])
      expect(reader.atWork(update), JSON.stringify(update)).toBe(true);
    for (const update of [
      { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "" } },
      { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n⚠ Model produced invalid output." } },
      { sessionUpdate: "agent_thought_chunk" },
      { sessionUpdate: "tool_call_update", toolCallId: "call_1", status: "pending" },
      { sessionUpdate: "usage_update", used: 1200, size: 200_000 },
      { sessionUpdate: "session_info_update", title: "Stoppers" },
    ])
      expect(reader.atWork(update), JSON.stringify(update)).toBe(false);
  });

  it("reads agy's notices as how the turn ended, and lets its retries pass", () => {
    const reader = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
    expect(reader.read(update("\n⚠ Model produced invalid output."))).toEqual([]);
    expect(reader.ending).toBeUndefined();
    reader.read(update("\n⚠ You have exhausted your quota on this model."));
    expect(reader.ending).toEqual({ end: "plan-limit", message: "You have exhausted your quota on this model." });
    const other = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
    other.read(update("\n⚠ Agent executor error: the model refused."));
    expect(other.ending).toEqual({ end: "failed", message: "Agent executor error: the model refused." });
  });

  it("keeps a warning Kinora writes in the answer, wherever agy cuts it", () => {
    for (const pieces of [
      ["The lift is fine.", "\n\n⚠️ Stopper 2 has no sensor, so check it.", " The rest is right."],
      ["The lift is fine.\n\n", "⚠", "️ Stopper 2 has no sensor, so check it. The rest is right."],
      ["The lift is fine.\n\n⚠️ Stopper 2 has no sensor, so check it. The rest is right."],
    ]) {
      const reader = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
      const events = [...pieces.flatMap((piece) => reader.read(update(piece))), ...reader.finish({})];
      expect(reader.ending).toBeUndefined();
      expect(events.filter((event) => event.type === "text")).toEqual([{ type: "text", text: "The lift is fine.\n\n⚠️ Stopper 2 has no sensor, so check it. The rest is right." }]);
    }
    // The last piece of the answer may be the warning, and a tool use may come after one.
    const last = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
    expect([...last.read(update("All done. ")), ...last.read(update("⚠️ Check stopper 2.")), ...last.flush()]).toEqual([{ type: "text", text: "All done. ⚠️ Check stopper 2." }]);
    expect(last.ending).toBeUndefined();
    const goesOn = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
    goesOn.read(update("⚠ Stopper 2 has no sensor."));
    expect(goesOn.read({ sessionUpdate: "tool_call", toolCallId: "call_1", name: "mcp_kinemate_overview", status: "pending" })).toEqual([{ type: "text", text: "⚠ Stopper 2 has no sensor." }]);
    expect(goesOn.ending).toBeUndefined();
  });

  it("keeps what Kinora said before agy's notice, and tells an earlier notice as words", () => {
    const reader = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
    reader.read(update("Looking at the stopper."));
    reader.read(update("\n⚠ The connection was lost."));
    reader.read(update("\n⚠ You have exhausted your quota on this model."));
    expect(reader.flush()).toEqual([{ type: "text", text: "Looking at the stopper.\n⚠ The connection was lost." }]);
    expect(reader.ending).toEqual({ end: "plan-limit", message: "You have exhausted your quota on this model." });
  });

  it("tells of a tool once its input is known, and that it failed", () => {
    const reader = new AcpReader(OPENCODE, "opencode/big-pickle");
    const call = { toolCallId: "call_1", name: "kinemate_list_children", title: "kinemate_list_children", kind: "other" };
    expect(reader.read({ sessionUpdate: "tool_call", ...call, status: "pending", rawInput: {} })).toEqual([]);
    const [start] = reader.read({ sessionUpdate: "tool_call_update", ...call, status: "in_progress", rawInput: { path: "Unit" } });
    expect(start).toMatchObject({ type: "tool", id: "call_1" });
    const [end] = reader.read({ sessionUpdate: "tool_call_update", toolCallId: "call_1", status: "failed", content: [{ type: "content", content: { type: "text", text: "No such path." } }] });
    expect(end).toMatchObject({ type: "tool-end", id: "call_1", failed: true, why: "No such path." });
  });

  it("gives a permission with no input the input the program told of before", () => {
    const reader = new AcpReader(OPENCODE, "opencode/big-pickle");
    const call = { toolCallId: "call_1", name: "kinemate_list_children", title: "kinemate_list_children", kind: "other" };
    reader.read({ sessionUpdate: "tool_call", ...call, status: "pending", rawInput: { path: "Unit" } });
    expect(reader.inputFor({ toolCallId: "call_1", rawInput: {} })).toEqual({ path: "Unit" });
    expect(reader.inputFor({ toolCallId: "call_1", rawInput: { path: "Other" } })).toEqual({ path: "Other" });
    expect(reader.inputFor({ toolCallId: "call_2" })).toEqual({});
  });

  it("counts only this turn's share of a session's cost", () => {
    const reader = new AcpReader(OPENCODE, "opencode/big-pickle", undefined, { usd: 0.5, models: {} });
    reader.read({ sessionUpdate: "usage_update", used: 1, size: 2, cost: { amount: 0.75, currency: "USD" } });
    expect(reader.cost()).toMatchObject({ usd: 0.25, usdExact: true });
    expect(reader.total().usd).toBe(0.75);
  });

  it("estimates the cost from the tokens when the program says none, and says it is unknown for a model with no price", () => {
    const priced = new AcpReader(ANTIGRAVITY, "gemini-4-neon");
    priced.finish({ inputTokens: 1_000_000, outputTokens: 100_000, cachedReadTokens: 0, totalTokens: 1_100_000 });
    expect(priced.cost()).toEqual({ tokens: { in: 1_000_000, out: 100_000, cacheRead: 0, cacheWrite: 0 }, usd: expect.closeTo(3 + 1.5, 10), usdExact: false });
    const unknown = new AcpReader(ANTIGRAVITY, "");
    unknown.finish({ inputTokens: 100, outputTokens: 10, totalTokens: 110 });
    expect(unknown.cost()).toEqual({ tokens: { in: 100, out: 10, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false, unpriced: true });
  });

  it("takes the model that answered from Gemini CLI's answer, as on Auto it names none before", () => {
    const reader = new AcpReader(GEMINI_CLI, "auto");
    const meta = { quota: { model_usage: [{ model: "gemini-3.5-flash-lite", token_count: { input_tokens: 10, output_tokens: 1 } }, { model: "gemini-3.1-pro-preview-customtools", token_count: { input_tokens: 1200, output_tokens: 60 } }] } };
    reader.finish({ inputTokens: 1200, outputTokens: 60, cachedReadTokens: 800, thoughtTokens: 30, totalTokens: 1260 }, meta);
    expect([...reader.byModel().keys()]).toEqual(["gemini-3.1-pro-preview-customtools"]);
    expect(reader.cost()).toMatchObject({ usdExact: false, usd: expect.closeTo((400 * 2 + 90 * 12 + 800 * 0.2) / 1e6, 10) });
    expect(answeredBy(undefined)).toBeUndefined();
    expect(answeredBy({ quota: { model_usage: [{ token_count: {} }] } })).toBeUndefined();
  });
});
