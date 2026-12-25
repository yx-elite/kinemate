import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { PlanLimit, RunCost, RunEvent, SessionTotal, Tokens } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { Ending } from "../adapter.ts";
import { sumTokens } from "../tokens.ts";
import { TOOLBOX, TOOLBOX_TOOLS, type Tool, ToolUses } from "../tools.ts";
import { CLAUDE_CODE } from "./kind.ts";
import { estimateUsd } from "./prices.ts";

/** Claude Code names the tool box's tools `mcp__kinemate__<tool>`. */
export const PREFIX = `mcp__${TOOLBOX}__`;

/** Claude Code's own web tools, and the names Kinemate gives them. */
export const CLAUDE_WEB_TOOLS: ReadonlyMap<string, string> = new Map([
  ["WebSearch", "web_search"],
  ["WebFetch", "web_fetch"],
]);

/**
 * A tool by Claude Code's name, as the shared run knows it: the tool box's without its prefix, the
 * web tools by Kinemate's names. Any other keeps Claude Code's name, also one with the prefix that
 * the tool box doesn't have.
 */
export function toolOf(name: string): Tool {
  const own = name.startsWith(PREFIX) ? name.slice(PREFIX.length) : undefined;
  if (own && TOOLBOX_TOOLS.includes(own)) return { name: own, kind: "toolbox" };
  const web = CLAUDE_WEB_TOOLS.get(name);
  return web ? { name: web, kind: "web" } : { name, kind: "other" };
}

/**
 * Turns what Claude Code sends into Kinemate's run events, one message at a time. It keeps the
 * tokens so far and the plan's usage limit; the tool uses that haven't ended are in `tools`.
 */
export class RunReader {
  /**
   * `resumed` is the session the run goes on from, so only a new one is told. `before` is what that
   * session cost so far: Claude Code counts a resumed session's earlier turns in its totals too.
   */
  private readonly session: { resumed?: string; before?: SessionTotal };
  /** The tool uses so far: which are open, and which hand in a draft. */
  readonly tools: ToolUses;
  constructor(session: { resumed?: string; before?: SessionTotal } = {}, tools = new ToolUses()) {
    this.session = session;
    this.tools = tools;
  }

  /** Tokens by the API message they came with: Claude Code repeats a message's usage with each of its parts. */
  private usage = new Map<string, { model: string; tokens: Tokens }>();
  private exact?: { usd: number; byModel: Map<string, Tokens> };
  /** The session and what it cost so far, once Claude Code said so with its result. */
  counted?: { id: string; total: SessionTotal };
  limit?: PlanLimit;
  /** Set when Claude Code has said how the run ended, or that the tool box didn't start. */
  ending?: Ending;
  /** What Claude Code said of the tool box, when it isn't connected to it. */
  noToolbox?: string;

  read(message: SDKMessage): RunEvent[] {
    switch (message.type) {
      case "system":
        if (message.subtype === "init") {
          const toolbox = message.mcp_servers.find((server) => server.name === TOOLBOX);
          if (toolbox?.status !== "connected") {
            this.noToolbox = toolbox?.status ?? "missing";
            this.ending = { end: "failed", message: t("ai.run.toolboxMissing") };
          }
          if (message.session_id && message.session_id !== this.session.resumed) return [{ type: "session", id: message.session_id }];
        }
        return [];
      case "assistant":
        return this.assistant(message);
      case "user": {
        const content = message.message.content;
        if (!Array.isArray(content)) return [];
        return content.flatMap((block): RunEvent[] => {
          if (block.type !== "tool_result") return [];
          const failed = block.is_error === true;
          return this.tools.end(block.tool_use_id, failed, failed ? resultText(block.content) : undefined);
        });
      }
      case "rate_limit_event": {
        const limit = planLimit(message.rate_limit_info);
        if (!limit) return [];
        this.limit = limit;
        const windows = planWindows(message.rate_limit_info);
        return [{ type: "limit", ...limit, ...(windows.length > 0 && { windows }) }];
      }
      case "result":
        return this.result(message);
      default:
        return [];
    }
  }

  /** What the run cost: Claude Code's own number once it said it, else the estimate from the tokens. */
  cost(): RunCost {
    if (this.exact) return { tokens: sumTokens(this.exact.byModel.values()), usd: this.exact.usd, usdExact: true };
    const byModel = this.byModel();
    return { tokens: sumTokens(byModel.values()), usd: estimateUsd(byModel), usdExact: false };
  }

  /** Tokens by model, such as "claude-opus-5-5". */
  byModel(): Map<string, Tokens> {
    if (this.exact) return this.exact.byModel;
    const byModel = new Map<string, Tokens>();
    for (const { model, tokens } of this.usage.values()) byModel.set(model, sumTokens([byModel.get(model) ?? sumTokens([]), tokens]));
    return byModel;
  }

  private assistant(message: Extract<SDKMessage, { type: "assistant" }>): RunEvent[] {
    const events: RunEvent[] = [];
    for (const block of message.message.content) {
      if (block.type === "text" && block.text.trim()) events.push({ type: "text", text: block.text });
      if (block.type === "tool_use") events.push(this.tools.start(block.id, toolOf(block.name), block.input as Record<string, unknown>));
    }
    const { id, model, usage } = message.message;
    if (usage && model !== "<synthetic>") {
      this.usage.set(id, {
        model,
        tokens: {
          in: usage.input_tokens ?? 0,
          out: usage.output_tokens ?? 0,
          cacheRead: usage.cache_read_input_tokens ?? 0,
          cacheWrite: usage.cache_creation_input_tokens ?? 0,
        },
      });
      events.push({ type: "cost", ...this.cost() });
    }
    return events;
  }

  private result(message: Extract<SDKMessage, { type: "result" }>): RunEvent[] {
    const byModel = new Map(
      Object.entries(message.modelUsage ?? {}).map(([model, used]) => [
        model,
        { in: used.inputTokens, out: used.outputTokens, cacheRead: used.cacheReadInputTokens, cacheWrite: used.cacheCreationInputTokens },
      ]),
    );
    const total = { usd: message.total_cost_usd, byModel: byModel.size > 0 ? byModel : this.byModel() };
    this.exact = this.sinceBefore(total);
    const said = message.subtype === "success" ? message.result : message.errors.join(" ");
    if (message.subtype === "error_max_budget_usd") this.ending = { end: "spending-limit" };
    else if (!message.is_error) this.ending = { end: "done" };
    else if (this.limit?.status === "rejected") this.ending = { end: "plan-limit", message: said };
    else this.ending = { end: "failed", message: said || t("ai.run.stoppedWithError", { program: CLAUDE_CODE }) };
    if (message.session_id) this.counted = { id: message.session_id, total: { usd: total.usd, models: Object.fromEntries(total.byModel) } };
    return [{ type: "cost", ...this.cost() }];
  }

  /**
   * This run's own share of Claude Code's totals. A resumed session usually goes on from the totals
   * it saved, so its first result also counts the turns before; then this run's share is the total
   * less `before`. When Claude Code started counting again from nothing, such as when it couldn't
   * save its totals after a stop, the total is this run's alone. Whichever is nearer to the tokens
   * this run's own messages said they used is the one.
   */
  private sinceBefore(total: { usd: number; byModel: Map<string, Tokens> }): { usd: number; byModel: Map<string, Tokens> } {
    const { before } = this.session;
    if (!before) return total;
    const byModel = new Map<string, Tokens>();
    let counting = total.usd >= before.usd;
    for (const [model, tokens] of total.byModel) {
      const was = before.models[model] ?? sumTokens([]);
      const added = { in: tokens.in - was.in, out: tokens.out - was.out, cacheRead: tokens.cacheRead - was.cacheRead, cacheWrite: tokens.cacheWrite - was.cacheWrite };
      if (Object.values(added).some((count) => count < 0)) counting = false;
      if (Object.values(added).some((count) => count > 0)) byModel.set(model, added);
    }
    if (!counting) return total;
    const since = { usd: Math.max(0, total.usd - before.usd), byModel };
    const seen = allTokens([...this.usage.values()].map((used) => used.tokens));
    return Math.abs(allTokens(byModel.values()) - seen) <= Math.abs(allTokens(total.byModel.values()) - seen) ? since : total;
  }
}

/** Every token in `all`, of every kind, as one number. */
function allTokens(all: Iterable<Tokens>): number {
  const sum = sumTokens(all);
  return sum.in + sum.out + sum.cacheRead + sum.cacheWrite;
}

type Window = { utilization?: number; resetsAt?: number; status?: PlanLimit["status"] };

/** The windows of a plan's limit, shortest first: 5-hour, then weekly, then any other by name. */
const WINDOW_ORDER = ["five_hour", "seven_day", "seven_day_opus", "seven_day_sonnet"];
const windowRank = (name: string) => (WINDOW_ORDER.includes(name) ? WINDOW_ORDER.indexOf(name) : WINDOW_ORDER.length);

/** The windows in a rate limit event, each the way `planLimit` reads one. */
function usedWindows(info: object): [string, Window][] {
  return Object.entries(((info as { unifiedWindows?: Record<string, Window> }).unifiedWindows ?? {}) as Record<string, Window>).filter(
    ([, window]) => typeof window.utilization === "number",
  );
}

/** Every window a rate limit event names, such as 5-hour and weekly, shortest first. */
function planWindows(info: { status: PlanLimit["status"] }): PlanLimit[] {
  return usedWindows(info)
    .sort(([a], [b]) => windowRank(a) - windowRank(b) || a.localeCompare(b))
    .map(([window, { utilization, resetsAt, status }]) => ({
      window,
      used: utilization ?? 0,
      resetsAt: resetsAt === undefined ? null : new Date(resetsAt * 1000).toISOString(),
      status: status ?? info.status,
    }));
}

/**
 * The plan's usage limit from a rate limit event. On a plan login the share used is in
 * `unifiedWindows` (measured in Step 0), so that comes first: the window the event names, else
 * the fullest. Older events have it in `utilization`.
 */
function planLimit(info: { status: PlanLimit["status"]; resetsAt?: number; rateLimitType?: string; utilization?: number }): PlanLimit | undefined {
  const windows = usedWindows(info);
  const named = windows.find(([name]) => name === info.rateLimitType);
  const fullest = windows.sort(([, a], [, b]) => (b.utilization ?? 0) - (a.utilization ?? 0))[0];
  const [name, window] = named ?? fullest ?? [info.rateLimitType ?? "five_hour", info];
  if (typeof window.utilization !== "number" && info.status !== "rejected") return undefined;
  const resetsAt = window.resetsAt ?? info.resetsAt;
  return {
    window: name,
    used: window.utilization ?? 1,
    resetsAt: resetsAt === undefined ? null : new Date(resetsAt * 1000).toISOString(),
    status: window.status ?? info.status,
  };
}

/** The words a failed tool gave back, as one short text, or undefined when it gave none. */
function resultText(content: unknown): string | undefined {
  const parts = typeof content === "string" ? [content] : Array.isArray(content) ? content.flatMap((part) => (part && typeof part === "object" && "text" in part && typeof part.text === "string" ? [part.text] : [])) : [];
  const text = parts.join("\n").replace(/<\/?tool_use_error>/g, "").trim();
  return text ? text.slice(0, 2000) : undefined;
}
