import { describe, expect, it } from "vitest";
import { CodexReader, failedEnding, tokensOf } from "./reader.ts";

const THREAD = "019b0000-0000-7000-8000-000000000001";
const TURN = "019b0000-0000-7000-8000-000000000002";
const on = (params: Record<string, unknown>) => ({ threadId: THREAD, turnId: TURN, ...params });

/** A reader in the middle of this test's turn. */
function reading(before?: ConstructorParameters<typeof CodexReader>[2]) {
  const reader = new CodexReader("gpt-6.2-sol", undefined, before);
  reader.thread = THREAD;
  reader.turn = TURN;
  return reader;
}

const usage = (total: number, last: number) => ({
  total: { totalTokens: total, inputTokens: total, cachedInputTokens: total / 2, cacheWriteInputTokens: 0, outputTokens: total / 10, reasoningOutputTokens: 0 },
  last: { totalTokens: last, inputTokens: last, cachedInputTokens: last / 2, cacheWriteInputTokens: 0, outputTokens: last / 10, reasoningOutputTokens: 0 },
});

describe("reading Codex", () => {
  it("joins a message's pieces and sends it whole once it is done", () => {
    const reader = reading();
    expect(reader.read("item/agentMessage/delta", on({ itemId: "msg_1", delta: "A stopper " }))).toEqual([]);
    expect(reader.read("item/agentMessage/delta", on({ itemId: "msg_1", delta: "rises 25 mm." }))).toEqual([]);
    expect(reader.read("item/completed", on({ item: { type: "agentMessage", id: "msg_1", text: "A stopper rises 25 mm." } }))).toEqual([{ type: "text", text: "A stopper rises 25 mm." }]);
    // A message that came whole, without pieces, gives its own text.
    expect(reader.read("item/completed", on({ item: { type: "agentMessage", id: "msg_2", text: "Done." } }))).toEqual([{ type: "text", text: "Done." }]);
  });

  it("knows a Codex at work from one that only shows it is still there", () => {
    const reader = reading();
    expect(reader.atWork("item/agentMessage/delta", on({ itemId: "msg_1", delta: "A stopper " }))).toBe(true);
    expect(reader.atWork("item/reasoning/summaryTextDelta", on({ itemId: "rs_1", delta: "The rod" }))).toBe(true);
    expect(reader.atWork("item/started", on({ item: { type: "reasoning", id: "rs_1" } }))).toBe(true);
    expect(reader.atWork("item/agentMessage/delta", on({ itemId: "msg_1", delta: "" }))).toBe(false);
    expect(reader.atWork("item/agentMessage/delta", on({ turnId: "another", itemId: "msg_1", delta: "Hello" }))).toBe(false);
    expect(reader.atWork("mcpServer/startupStatus/updated", on({ name: "kinemate", status: "ready" }))).toBe(false);
  });

  it("tells the tool box's tools by their own names, and other servers' as other tools", () => {
    const reader = reading();
    const call = { type: "mcpToolCall", id: "exec-1", server: "kinemate", tool: "overview", arguments: {}, status: "inProgress" };
    expect(reader.read("item/started", on({ item: call }))).toEqual([{ type: "tool", id: "exec-1", tool: "overview", words: "Looking at the whole machine", paths: [] }]);
    expect(reader.openCall({ name: "overview", kind: "toolbox" })).toBe("exec-1");
    expect(reader.read("item/completed", on({ item: { ...call, status: "completed" } }))).toEqual([{ type: "tool-end", id: "exec-1", failed: false }]);
    const other = { type: "mcpToolCall", id: "exec-2", server: "files", tool: "read", arguments: {}, status: "inProgress" };
    expect(reader.read("item/started", on({ item: other }))).toEqual([{ type: "tool", id: "exec-2", tool: "files.read", words: "Using files.read", paths: [] }]);
    expect(reader.read("item/completed", on({ item: { ...other, status: "failed", error: { message: "user cancelled MCP tool call" } } }))).toEqual([{ type: "tool-end", id: "exec-2", failed: true, why: "user cancelled MCP tool call" }]);
  });

  it("tells a web search once it says what it looked for", () => {
    const reader = reading();
    expect(reader.read("item/started", on({ item: { type: "webSearch", id: "ws_1", query: "", action: null } }))).toEqual([]);
    const done = { type: "webSearch", id: "ws_1", query: "SMC CDQ2B32-25 stroke", action: { type: "search", query: "SMC CDQ2B32-25 stroke" } };
    expect(reader.read("item/completed", on({ item: done }))).toEqual([
      { type: "tool", id: "ws_1", tool: "web_search", words: "Searching the web for SMC CDQ2B32-25 stroke", paths: [] },
      { type: "tool-end", id: "ws_1", failed: false },
    ]);
  });

  it("counts only this turn's tokens, cache apart, and the thread's total for the next turn", () => {
    const reader = reading({ usd: 0, models: { "gpt-6.2-sol": { in: 10, out: 1, cacheRead: 10, cacheWrite: 0 } } });
    // Going on from a thread, Codex first tells the turn before's count: it isn't this turn's.
    reader.read("thread/tokenUsage/updated", { threadId: THREAD, turnId: "019b-old", tokenUsage: usage(200, 200) });
    reader.read("thread/tokenUsage/updated", on({ tokenUsage: usage(400, 200) }));
    reader.read("thread/tokenUsage/updated", on({ tokenUsage: usage(600, 200) }));
    expect(reader.tokens()).toEqual({ in: 200, out: 40, cacheRead: 200, cacheWrite: 0 });
    // Estimated from the price table: 200 in at $2, 40 out at $10 and 200 cache reads at $0.10 per million.
    expect(reader.cost()).toEqual({ tokens: reader.tokens(), usd: expect.closeTo(0.00082, 10), usdExact: false });
    expect(reader.total().models["gpt-6.2-sol"]).toEqual({ in: 210, out: 41, cacheRead: 210, cacheWrite: 0 });
  });

  it("keeps the tokens of a model with no price, and says its cost is unknown rather than 0", () => {
    const reader = new CodexReader("my-own-model");
    reader.thread = THREAD;
    reader.turn = TURN;
    reader.read("thread/tokenUsage/updated", on({ tokenUsage: usage(400, 400) }));
    expect(reader.cost()).toEqual({ tokens: { in: 200, out: 40, cacheRead: 200, cacheWrite: 0 }, usd: 0, usdExact: false, unpriced: true });
  });

  it("ends as Codex says: done, stopped, or failed by its error", () => {
    const end = (turn: Record<string, unknown>) => {
      const reader = reading();
      reader.read("turn/completed", { threadId: THREAD, turn: { id: TURN, ...turn } });
      return reader.ending;
    };
    expect(end({ status: "completed", error: null })).toEqual({ end: "done" });
    expect(end({ status: "interrupted", error: null })).toEqual({ end: "stopped" });
    expect(end({ status: "failed", error: { message: "You've hit your usage limit.", codexErrorInfo: "usageLimitExceeded" } })).toEqual({ end: "plan-limit", message: "You've hit your usage limit." });
    expect(end({ status: "failed", error: { message: "Bad request.", codexErrorInfo: "badRequest", additionalDetails: "No such model." } })).toEqual({ end: "failed", message: "Bad request. No such model." });
  });

  it("keeps only the errors Codex won't try again after", () => {
    const reader = reading();
    reader.read("error", on({ error: { message: "Reconnecting... 2/5", codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: 401 } } }, willRetry: true }));
    expect(reader.lastError()).toBeUndefined();
    reader.read("error", on({ error: { message: "Unauthorized", codexErrorInfo: "unauthorized" }, willRetry: false }));
    expect(reader.lastError()?.message).toMatch(/not signed in/);
  });

  it("tells the plan's limits, the window nearest its end first", () => {
    const reader = reading();
    const rateLimits = { limitId: "codex", primary: { usedPercent: 20, windowDurationMins: 300, resetsAt: 1797600000 }, secondary: { usedPercent: 64, windowDurationMins: 10080, resetsAt: 1798000000 }, planType: "plus" };
    const [event] = reader.read("account/rateLimits/updated", { rateLimits });
    expect(event).toMatchObject({ type: "limit", window: "seven_day", used: 0.64, status: "allowed", windows: [{ window: "five_hour", used: 0.2 }, { window: "seven_day", used: 0.64 }] });
    // An update with no windows, as with a provider of your own, tells nothing.
    expect(reader.read("account/rateLimits/updated", { rateLimits: { limitId: "codex", primary: null, secondary: null } })).toEqual([]);
  });

  it("leaves out what other threads say", () => {
    const reader = reading();
    expect(reader.read("item/agentMessage/delta", { threadId: "another", turnId: TURN, itemId: "m", delta: "Hello" })).toEqual([]);
    expect(reader.flush()).toEqual([]);
  });
});

describe("Codex's tokens and errors", () => {
  it("counts read cache apart from the input", () => {
    expect(tokensOf({ inputTokens: 1200, cachedInputTokens: 800, outputTokens: 90 })).toEqual({ in: 400, out: 90, cacheRead: 800, cacheWrite: 0 });
  });

  it("takes a spending limit of the account as a plan limit", () => {
    expect(failedEnding({ message: "Spend limit reached.", codexErrorInfo: "apiKeySpendLimitExceeded" }).end).toBe("plan-limit");
  });
});
