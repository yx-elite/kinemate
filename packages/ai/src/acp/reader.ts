import type { RunCost, RunEvent, SessionTotal, Tokens } from "@kinemate/schema";
import type { Ending } from "../adapter.ts";
import { estimatedCost } from "../prices.ts";
import { isObject } from "../program-lines.ts";
import { count, sumTokens } from "../tokens.ts";
import { TOOLBOX_TOOLS, type Tool, ToolUses } from "../tools.ts";
import type { AcpProgram } from "./programs.ts";

/**
 * A tool by the program's name, as the shared run knows it: the tool box's without the program's
 * prefix, the web tools by Kinemate's names. Any other keeps the program's name.
 */
export function toolOf(spec: AcpProgram, name: string): Tool {
  for (const prefix of spec.toolboxPrefixes) {
    const own = name.startsWith(prefix) ? name.slice(prefix.length) : undefined;
    if (own && TOOLBOX_TOOLS.includes(own)) return { name: own, kind: "toolbox" };
  }
  const web = spec.webTools[name];
  return web ? { name: web, kind: "web" } : { name, kind: "other" };
}

/**
 * The name of the tool a tool call uses. ACP has `name` since 2026, and a call that gives it is
 * known by it alone: a title may hold the model's own words, so it never names another tool. Before,
 * programs said it in the title ("Run mcp_kinemate_overview", "kinemate_overview") or in front of the
 * call's id ("overview-1765432100000"). Gemini CLI 0.74 names an MCP tool in `_meta` when it asks,
 * writes the tool before its input in the title ("ask_engineer(question: …)") and makes ids such as
 * "mcp_kinemate_overview__mcp_kinemate_overview_1797594613072_0". The first that names a tool box or
 * web tool wins; else the first given.
 */
export function toolNameOf(spec: AcpProgram, call: Record<string, unknown>): string {
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
  const name = text(call.name);
  if (name) return name;
  const id = text(call.toolCallId);
  const title = text(call.title);
  const mcp = isObject(call._meta) && isObject(call._meta["gemini-cli"]) && isObject(call._meta["gemini-cli"].mcp) ? call._meta["gemini-cli"].mcp : undefined;
  const named = mcp && text(mcp.server_name) && text(mcp.tool_name) ? `mcp_${text(mcp.server_name)}_${text(mcp.tool_name)}` : undefined;
  const candidates = [named, title, title?.replace(/^Run\s+/, ""), id?.replace(/-\d+$/, ""), id?.split("__")[0], title?.replace(/\([\s\S]*$/, "").trim()].filter((name): name is string => !!name);
  return candidates.find((name) => toolOf(spec, name).kind !== "other") ?? candidates[0] ?? "tool";
}

/** Kinds of tool call that touch this computer. A call of one of these is never the tool box's or the web's, whatever its name. */
const OWN_KINDS = new Set(["read", "edit", "delete", "move", "execute", "switch_mode"]);

/** The tool a tool call uses, as the shared run knows it. */
export function toolOfCall(spec: AcpProgram, call: Record<string, unknown>): Tool {
  const tool = toolOf(spec, toolNameOf(spec, call));
  return typeof call.kind === "string" && OWN_KINDS.has(call.kind) ? { name: toolNameOf(spec, call), kind: "other" } : tool;
}

/**
 * The input a tool call says it got, without what the program adds of its own, such as agy's
 * `toolSummary`. Gemini CLI tells no input, only a title with it in words (`titleInput`).
 */
export function inputOf(call: Record<string, unknown>): Record<string, unknown> | undefined {
  const input = isObject(call.rawInput) ? call.rawInput : undefined;
  if (!input) return titleInput(call.title);
  const { toolSummary: _summary, ...rest } = input;
  return rest;
}

/**
 * The input in a title such as "search_parts(text: Stopper)" or "parts_in_region(low: [0, 0, 0],
 * high: [10, 10, 10])", as Gemini CLI writes a tool box call: each `name: value` at the top level,
 * a list in brackets, and numbers as numbers. Only for the words of the call's row. Undefined for a
 * title with no input in it, or one it can't read this way, such as a question with ", " inside.
 */
export function titleInput(title: unknown): Record<string, unknown> | undefined {
  const found = typeof title === "string" ? /^[\w-]+\(([\s\S]*)\)$/.exec(title.trim()) : null;
  if (!found?.[1]) return undefined;
  const value = (text: string): unknown => {
    const trimmed = text.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) return trimmed.slice(1, -1).trim() ? topLevel(trimmed.slice(1, -1)).map(value) : [];
    return trimmed !== "" && Number.isFinite(Number(trimmed)) ? Number(trimmed) : trimmed;
  };
  const pairs = topLevel(found[1]).map((part) => /^(\w+): ([\s\S]*)$/.exec(part.trim()));
  if (pairs.length === 0 || pairs.some((pair) => !pair)) return undefined;
  return Object.fromEntries(pairs.map((pair) => [pair?.[1], value(pair?.[2] ?? "")]));
}

/** The parts of `text` between ", " outside brackets and parentheses, such as a path's "(SUB)". */
function topLevel(text: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const [at, char] of [...text].entries()) {
    if ("[(".includes(char)) depth += 1;
    if ("])".includes(char)) depth -= 1;
    if (char === "," && depth === 0 && text[at + 1] === " ") parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trimStart());
}

/** The words a failed tool gave back, as one short text, or undefined when it gave none. */
function failureText(call: Record<string, unknown>): string | undefined {
  const parts: string[] = [];
  if (Array.isArray(call.content)) {
    for (const item of call.content) {
      const inner = isObject(item) && isObject(item.content) ? item.content : undefined;
      if (inner && typeof inner.text === "string") parts.push(inner.text);
    }
  }
  if (isObject(call.rawOutput) && typeof call.rawOutput.error === "string") parts.push(call.rawOutput.error);
  if (typeof call.rawOutput === "string") parts.push(call.rawOutput);
  const text = [...new Set(parts)].join("\n").trim();
  return text ? text.slice(0, 2000) : undefined;
}

/** One tool call the program told of, and its input as last told. It reaches the chat once its input is known. */
type Call = { tool: Tool; started: boolean; input?: Record<string, unknown> };

/** Tokens as ACP's `usage` gives them. */
type AcpUsage = { inputTokens?: number; outputTokens?: number; cachedReadTokens?: number; cachedWriteTokens?: number; thoughtTokens?: number; totalTokens?: number };

/**
 * ACP's usage as Kinemate's tokens. A program may count its thinking inside the output tokens, or
 * apart from them: when the parts add up to the total only with the thinking, it is apart, and goes
 * to the output. A program that passes on Gemini's own counts (`geminiCounts`), such as Gemini CLI,
 * has the cache reads inside the input and the thinking apart from the output and the total: the
 * cache reads come out of the input, and the thinking goes to the output.
 */
export function tokensOf(usage: AcpUsage, geminiCounts = false): Tokens {
  const tokens = { in: count(usage.inputTokens), out: count(usage.outputTokens), cacheRead: count(usage.cachedReadTokens), cacheWrite: count(usage.cachedWriteTokens) };
  const thought = count(usage.thoughtTokens);
  if (geminiCounts) return { ...tokens, in: Math.max(0, tokens.in - tokens.cacheRead), out: tokens.out + thought };
  const parts = tokens.in + tokens.out + tokens.cacheRead + tokens.cacheWrite;
  if (thought > 0 && count(usage.totalTokens) === parts + thought) tokens.out += thought;
  return tokens;
}

/**
 * The model that did most of a turn, as Gemini CLI names it in its answer's `_meta`
 * (`quota.model_usage`, each model with its tokens), or undefined when it names none.
 */
export function answeredBy(meta: unknown): string | undefined {
  const used = isObject(meta) && isObject(meta.quota) && Array.isArray(meta.quota.model_usage) ? meta.quota.model_usage : [];
  const tokens = (entry: Record<string, unknown>) => (isObject(entry.token_count) ? count(entry.token_count.input_tokens) + count(entry.token_count.output_tokens) : 0);
  const named = used.filter((entry): entry is Record<string, unknown> => isObject(entry) && typeof entry.model === "string" && !!entry.model.trim());
  return named.sort((a, b) => tokens(b) - tokens(a))[0]?.model as string | undefined;
}

/**
 * Turns what an ACP program sends in `session/update` into Kinemate's run events, one update at a
 * time. A message comes in small pieces: they are joined, and the text goes out whole when
 * something else happens, as with Claude Code. It keeps the tokens and the cost so far.
 */
export class AcpReader {
  private readonly spec: AcpProgram;
  readonly tools: ToolUses;
  /** What the session cost before this run, as the last run said. */
  private readonly before?: SessionTotal;
  private readonly calls = new Map<string, Call>();
  private text = "";
  /** The model the run uses, for the tokens by model. */
  model: string;
  /** This run's tokens, once the program said them at the end of the turn. */
  private tokens?: Tokens;
  /** The session's cost so far, in US dollars, when the program says it. */
  private sessionUsd?: number;
  /** A notice of the program's, held until it is known that nothing comes after it. */
  private notice = "";

  constructor(spec: AcpProgram, model: string, tools = new ToolUses(), before?: SessionTotal) {
    this.spec = spec;
    this.model = model;
    this.tools = tools;
    this.before = before;
  }

  read(update: Record<string, unknown>): RunEvent[] {
    if (this.atWork(update)) this.goOn();
    switch (update.sessionUpdate) {
      case "agent_message_chunk":
        return this.chunk(update.content);
      case "tool_call":
      case "tool_call_update":
        return [...this.flush(), ...this.toolCall(update)];
      case "usage_update": {
        const cost = isObject(update.cost) ? update.cost : undefined;
        if (cost?.currency !== "USD" || typeof cost.amount !== "number") return [];
        this.sessionUsd = cost.amount;
        // The words first: a cost past the spending limit ends the run, and nothing after it is told.
        return [...this.flush(), { type: "cost", ...this.cost(false) }];
      }
      // Its thinking, its plan, its commands and modes, its title: nothing the chat shows.
      default:
        return update.sessionUpdate === "agent_thought_chunk" || update.sessionUpdate === "plan" ? this.flush() : [];
    }
  }

  /**
   * True for an update in which Kinora says or thinks something, begins a tool call, or writes more of its
   * input, also when it makes no event yet. An empty piece, a notice of the program's or news of the session, such as its
   * title or the room left in it, comes from a program that hangs too.
   */
  atWork(update: Record<string, unknown>): boolean {
    if (update.sessionUpdate === "tool_call") return true;
    // In ACP a call is pending while its input still comes in. The programs known so far tell a call only once its input is whole.
    if (update.sessionUpdate === "tool_call_update") return update.status === "pending" && isObject(update.rawInput) && Object.keys(update.rawInput).length > 0;
    if (update.sessionUpdate !== "agent_message_chunk" && update.sessionUpdate !== "agent_thought_chunk") return false;
    const text = isObject(update.content) ? update.content.text : undefined;
    return typeof text === "string" && text.trim() !== "" && !this.spec.notice?.test(text);
  }

  /** Kinora goes on, so what looked like a notice of the program's were words of the answer: back into the text. */
  private goOn() {
    this.text += this.notice;
    this.notice = "";
  }

  /** How the turn ended, when the last thing the program told is a notice of its own. */
  get ending(): Ending | undefined {
    if (!this.spec.notice || !this.notice) return undefined;
    const message = this.notice.replace(this.spec.notice, "").trim();
    return { end: this.spec.quotaWords?.test(message) ? "plan-limit" : "failed", message };
  }

  /** The text so far as one event, once something else happens or the turn ends. */
  flush(): RunEvent[] {
    const text = this.text;
    this.text = "";
    return text.trim() ? [{ type: "text", text: text.trim() }] : [];
  }

  /**
   * The tokens the program said at the end of the turn, and the model that answered when its
   * `_meta` names it: Gemini CLI on "Auto" names no model before, only after.
   */
  finish(usage: unknown, meta?: unknown): RunEvent[] {
    if (isObject(usage)) this.tokens = tokensOf(usage as AcpUsage, this.spec.geminiCounts);
    this.model = answeredBy(meta) ?? this.model;
    return [...this.flush(), { type: "cost", ...this.cost(false) }];
  }

  /**
   * What the run cost. The program's own number counts the whole session, so this run's share is
   * the total less what the session cost before. Without one, it is Kinemate's estimate from the
   * tokens (`prices.ts`), never exact, and unknown for a model with no price there.
   */
  cost(exact = true): RunCost {
    const tokens = this.tokens ?? sumTokens([]);
    if (this.sessionUsd === undefined) return estimatedCost(this.byModel(), tokens);
    return { tokens, usd: Math.max(0, this.sessionUsd - (this.before?.usd ?? 0)), usdExact: exact };
  }

  /** Tokens by model. */
  byModel(): Map<string, Tokens> {
    return this.tokens ? new Map([[this.model, this.tokens]]) : new Map();
  }

  /** What the session cost so far, this run included, for the next turn's `before`. */
  total(): SessionTotal {
    const models: Record<string, Tokens> = { ...this.before?.models };
    if (this.tokens) models[this.model] = sumTokens([models[this.model] ?? sumTokens([]), this.tokens]);
    return { usd: this.sessionUsd ?? this.before?.usd ?? 0, models };
  }

  private chunk(content: unknown): RunEvent[] {
    if (!isObject(content) || content.type !== "text" || typeof content.text !== "string") return [];
    const notice = this.spec.notice;
    if (notice?.test(content.text)) {
      // agy retries an empty reply by itself, and says so each time.
      if (/^Model produced invalid output\.?$/.test(content.text.replace(notice, "").trim())) return [];
      this.goOn();
      this.notice = content.text;
      return [];
    }
    this.text += content.text;
    return [];
  }

  private toolCall(update: Record<string, unknown>): RunEvent[] {
    const id = typeof update.toolCallId === "string" ? update.toolCallId : undefined;
    if (!id) return [];
    let call = this.calls.get(id);
    if (!call) {
      call = { tool: toolOfCall(this.spec, update), started: false };
      this.calls.set(id, call);
    }
    const events: RunEvent[] = [];
    const input = inputOf(update);
    if (input && Object.keys(input).length > 0) call.input = input;
    const status = update.status;
    const done = status === "completed" || status === "failed";
    // Some programs tell a call before its input, then again with it: the words need the input.
    if (!call.started && ((input && Object.keys(input).length > 0) || status === "in_progress" || done)) {
      call.started = true;
      events.push(this.tools.start(id, call.tool, input ?? {}));
    }
    if (done) events.push(...this.tools.end(id, status === "failed", status === "failed" ? failureText(update) : undefined));
    return events;
  }

  /** The tool a call uses, once the program told of it, for a permission it asks. */
  toolFor(call: Record<string, unknown>): Tool {
    const id = typeof call.toolCallId === "string" ? call.toolCallId : undefined;
    const told = id ? this.calls.get(id)?.tool : undefined;
    if (!told) return toolOfCall(this.spec, call);
    // The same call: a program may give it other words when it asks, but never another kind.
    return typeof call.kind === "string" && OWN_KINDS.has(call.kind) ? { name: told.name, kind: "other" } : told;
  }

  /**
   * The input of a call a permission asks about. OpenCode asks about an MCP tool with no input, so
   * then it is the input the program told of before.
   */
  inputFor(call: Record<string, unknown>): Record<string, unknown> {
    const asked = inputOf(call);
    if (asked && Object.keys(asked).length > 0) return asked;
    const id = typeof call.toolCallId === "string" ? call.toolCallId : undefined;
    return (id && this.calls.get(id)?.input) || {};
  }
}
