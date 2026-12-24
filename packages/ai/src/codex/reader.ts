import type { RunCost, RunEvent, SessionTotal, Tokens } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { Ending } from "../adapter.ts";
import { isObject } from "../program-lines.ts";
import { estimatedCost } from "../prices.ts";
import { sumTokens } from "../tokens.ts";
import { TOOLBOX, TOOLBOX_TOOLS, type Tool, ToolUses } from "../tools.ts";
import { CODEX } from "./home.ts";
import { codexLimits, RateLimits } from "./plan-usage.ts";

/** The kinds of Codex item that are tools: each becomes a tool use in the chat. */
const TOOL_ITEMS = new Set(["mcpToolCall", "webSearch", "commandExecution", "fileChange", "dynamicToolCall"]);

/** The tool of an MCP tool call: the tool box's by its own name, any other server's by `server.tool`. */
export function mcpTool(server: unknown, name: unknown): Tool {
  const tool = String(name ?? "tool");
  return server === TOOLBOX && TOOLBOX_TOOLS.includes(tool) ? { name: tool, kind: "toolbox" } : { name: `${String(server ?? "mcp")}.${tool}`, kind: "other" };
}

/** The tool of a Codex item, as the shared run knows it, and its input, or undefined for an item that is no tool. */
export function toolOfItem(item: Record<string, unknown>): { tool: Tool; input: Record<string, unknown> } | undefined {
  switch (item.type) {
    case "mcpToolCall":
      return { tool: mcpTool(item.server, item.tool), input: isObject(item.arguments) ? item.arguments : {} };
    case "webSearch": {
      const action = isObject(item.action) ? item.action : {};
      if (action.type === "openPage" || action.type === "findInPage") return { tool: { name: "web_fetch", kind: "web" }, input: { url: action.url } };
      return { tool: { name: "web_search", kind: "web" }, input: { query: item.query || (Array.isArray(action.queries) ? action.queries[0] : action.query) } };
    }
    case "commandExecution":
      return { tool: { name: "shell", kind: "other" }, input: { command: item.command } };
    case "fileChange":
      return { tool: { name: "edit files", kind: "other" }, input: {} };
    case "dynamicToolCall":
      return { tool: { name: String(item.tool ?? "tool"), kind: "other" }, input: isObject(item.arguments) ? item.arguments : {} };
    default:
      return undefined;
  }
}

/** One count of tokens as Codex gives it. */
type Breakdown = { inputTokens?: number; cachedInputTokens?: number; cacheWriteInputTokens?: number; outputTokens?: number };

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0);

/** Codex's tokens as Kinemate's. Codex counts read cache inside the input; Kinemate counts them apart. Thinking is inside the output. */
export function tokensOf(breakdown: Breakdown): Tokens {
  const cacheRead = count(breakdown.cachedInputTokens);
  return { in: Math.max(0, count(breakdown.inputTokens) - cacheRead), out: count(breakdown.outputTokens), cacheRead, cacheWrite: count(breakdown.cacheWriteInputTokens) };
}

/** `a` less `b`, never below 0. */
const less = (a: Tokens, b: Tokens): Tokens => ({ in: Math.max(0, a.in - b.in), out: Math.max(0, a.out - b.out), cacheRead: Math.max(0, a.cacheRead - b.cacheRead), cacheWrite: Math.max(0, a.cacheWrite - b.cacheWrite) });

/** How a turn that failed ended, by Codex's error: a usage or spending limit of the account, or the error's words. */
export function failedEnding(error: unknown): Ending {
  const said = isObject(error) ? error : {};
  const info = said.codexErrorInfo;
  const message = [said.message, said.additionalDetails].filter((part): part is string => typeof part === "string" && !!part.trim()).join(" ") || t("ai.run.withError", { program: CODEX });
  if (info === "usageLimitExceeded" || (typeof info === "string" && /SpendLimitExceeded$/.test(info))) return { end: "plan-limit", message };
  if (info === "unauthorized") return { end: "failed", message: `${t("ai.run.signInAgain", { program: CODEX })} ${message}` };
  return { end: "failed", message };
}

/**
 * Turns what Codex's app server tells of one turn into Kinemate's run events. A message comes in
 * small pieces: they are joined, and the text goes out whole once the message is done or something
 * else happens. It keeps this turn's tokens and how the turn ended.
 */
export class CodexReader {
  readonly tools: ToolUses;
  private readonly before?: SessionTotal;
  /** The thread and the turn read: notifications of others are left out. */
  thread?: string;
  turn?: string;
  /** The model the run uses, for the tokens by model. */
  model: string;
  private text = "";
  /** Messages that came in pieces: a done message without any gives its whole text. */
  private readonly pieces = new Set<string>();
  /** The tool of each tool item told so far, by its id. */
  private readonly calls = new Map<string, Tool>();
  /** The thread's tokens before this turn, and as last told. */
  private start?: Tokens;
  private latest?: Tokens;
  /** The last error Codex said it won't try again after. */
  private error?: Ending;
  /** How the turn ended, once Codex said. */
  ending?: Ending;

  constructor(model: string, tools = new ToolUses(), before?: SessionTotal) {
    this.model = model;
    this.tools = tools;
    this.before = before;
  }

  /** True for a notification of another thread or turn. */
  private other(params: Record<string, unknown>): boolean {
    if (this.thread && typeof params.threadId === "string" && params.threadId !== this.thread) return true;
    return !!this.turn && typeof params.turnId === "string" && params.turnId !== this.turn;
  }

  read(method: string, params: Record<string, unknown>): RunEvent[] {
    if (method === "account/rateLimits/updated") return this.limits(params.rateLimits);
    if (this.other(params)) return [];
    switch (method) {
      case "item/agentMessage/delta":
        if (typeof params.delta !== "string") return [];
        if (typeof params.itemId === "string") this.pieces.add(params.itemId);
        this.text += params.delta;
        return [];
      case "item/started":
        return isObject(params.item) ? this.started(params.item) : [];
      case "item/completed":
        return isObject(params.item) ? this.completed(params.item) : [];
      case "thread/tokenUsage/updated":
        // Codex may first tell the thread's tokens of the turn before: only this turn's count.
        if (!this.turn || params.turnId !== this.turn || !isObject(params.tokenUsage)) return [];
        this.tokensFrom(params.tokenUsage);
        // The estimate so far, so a spending limit can stop the run before it ends.
        return [{ type: "cost", ...this.cost() }];
      case "error":
        if (isObject(params.error) && params.willRetry !== true) this.error = failedEnding(params.error);
        return [];
      case "turn/started":
        if (isObject(params.turn) && typeof params.turn.id === "string") this.turn ??= params.turn.id;
        return [];
      case "turn/completed":
        if (isObject(params.turn)) this.ending = this.endingOf(params.turn);
        return this.flush();
      default:
        return [];
    }
  }

  /**
   * True for a notification in which Kinora says, thinks or does something in this turn, also when it
   * makes no event yet. An empty piece, or news such as a server's state, comes from a Codex that hangs too.
   */
  atWork(method: string, params: Record<string, unknown>): boolean {
    return method.startsWith("item/") && params.delta !== "" && !this.other(params);
  }

  private started(item: Record<string, unknown>): RunEvent[] {
    const found = toolOfItem(item);
    if (!found || typeof item.id !== "string") return item.type === "reasoning" ? this.flush() : [];
    // A web search says what it looked for only once it is done.
    if (item.type === "webSearch" && !found.input.query && !found.input.url) return this.flush();
    this.calls.set(item.id, found.tool);
    return [...this.flush(), this.tools.start(item.id, found.tool, found.input)];
  }

  /** The id of the open call of `tool`, newest first, for an approval Codex asks without naming its call. */
  openCall(tool: Tool): string | undefined {
    return [...this.calls].reverse().find(([id, open]) => open.name === tool.name && open.kind === tool.kind && this.tools.isOpen(id))?.[0];
  }

  private completed(item: Record<string, unknown>): RunEvent[] {
    if (item.type === "agentMessage" && typeof item.id === "string") {
      if (!this.pieces.has(item.id) && typeof item.text === "string") this.text += item.text;
      return this.flush();
    }
    const found = toolOfItem(item);
    if (!found || typeof item.id !== "string") return [];
    const events: RunEvent[] = [];
    if (!this.tools.isOpen(item.id)) events.push(...this.flush(), this.tools.start(item.id, found.tool, found.input));
    const failed = item.status === "failed" || item.status === "declined" || (item.type === "dynamicToolCall" && item.success === false);
    const why = isObject(item.error) && typeof item.error.message === "string" ? item.error.message : undefined;
    events.push(...this.tools.end(item.id, failed, failed ? why : undefined));
    return events;
  }

  private tokensFrom(usage: Record<string, unknown>) {
    if (!isObject(usage.total)) return;
    const total = tokensOf(usage.total);
    this.start ??= isObject(usage.last) ? less(total, tokensOf(usage.last)) : sumTokens([]);
    this.latest = total;
  }

  /** The plan's limits from a `account/rateLimits/updated`, as a `limit` event, when it holds any. */
  private limits(snapshot: unknown): RunEvent[] {
    const read = RateLimits.safeParse(snapshot);
    const windows = read.success ? codexLimits(read.data) : [];
    if (windows.length === 0) return [];
    // The window nearest its end stands for the plan.
    const nearest = windows.reduce((a, b) => (b.used > a.used ? b : a));
    return [{ type: "limit", ...nearest, windows }];
  }

  private endingOf(turn: Record<string, unknown>): Ending {
    switch (turn.status) {
      case "completed":
        return { end: "done" };
      case "interrupted":
        return { end: "stopped" };
      default:
        return isObject(turn.error) ? failedEnding(turn.error) : (this.error ?? { end: "failed", message: t("ai.run.unknownEnd", { reason: String(turn.status) }) });
    }
  }

  /** The text so far as one event, once something else happens or the turn ends. */
  flush(): RunEvent[] {
    const text = this.text.trim();
    this.text = "";
    return text ? [{ type: "text", text }] : [];
  }

  /** This turn's tokens: what the thread counts now, less what it counted before the turn. */
  tokens(): Tokens {
    return this.latest && this.start ? less(this.latest, this.start) : sumTokens([]);
  }

  /**
   * What the run cost. Codex says no price, so it is Kinemate's estimate from the tokens
   * (`prices.ts`), never exact, and unknown for a model with no price there.
   */
  cost(): RunCost {
    return estimatedCost(this.byModel(), this.tokens());
  }

  byModel(): Map<string, Tokens> {
    return this.latest ? new Map([[this.model, this.tokens()]]) : new Map();
  }

  /** What the thread cost so far, this run included, for the next turn's `before`. */
  total(): SessionTotal {
    const models: Record<string, Tokens> = { ...this.before?.models };
    if (this.latest) models[this.model] = sumTokens([models[this.model] ?? sumTokens([]), this.tokens()]);
    return { usd: 0, models };
  }

  /** The error that ended the turn, when the turn didn't say how it ended. */
  lastError(): Ending | undefined {
    return this.error;
  }
}
