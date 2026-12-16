import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { type PlanLimit, type RunCost, type RunEnd, type RunEvent, type SessionTotal, type SuggestedView, SuggestedViews, SuggestedTour, TimelineShow, type Tokens } from "@kinemate/schema";
import { estimateUsd, sumTokens } from "./run-prices.ts";

/** The tool box's name as an MCP server. Claude Code names its tools `mcp__kinemate__<tool>`. */
export const TOOLBOX = "kinemate";
const PREFIX = `mcp__${TOOLBOX}__`;
/** The tools that hand in a draft: a whole proposal, or a change to single steps or one group of the cycle. */
const HAND_INS = new Set(["submit_proposal", "change_steps", "add_step", "remove_step", "change_group"].map((tool) => PREFIX + tool));

/** Each field change_group may set, in words, for the group or belt `id` (or "it"). */
const GROUP_FIELD_WORDS: Record<string, (id: string) => string> = {
  on: (id) => `what ${id} is mounted on`,
  carries: (id) => `what ${id} carries`,
  startsAt: (id) => `where ${id} starts`,
  spins: (id) => `whether ${id} spins`,
  drivenBy: (id) => `what drives ${id}`,
  pinnedTo: (id) => `what ${id} is pinned to`,
  speed: (id) => `the speed of ${id}`,
  copies: (id) => `the copies of ${id}`,
};

/** The tool box's seventeen tools, all allowed without asking. */
export const TOOLBOX_TOOLS = [
  "overview",
  "list_children",
  "search_parts",
  "parts_in_region",
  "part_info",
  "ask_engineer",
  "submit_proposal",
  "cycle",
  "change_steps",
  "add_step",
  "remove_step",
  "change_group",
  "ask_to_change_approved",
  "play",
  "select_steps",
  "propose_see_through",
  "suggest_views",
  "tour_guide",
  "suggest_tour",
].map((tool) => PREFIX + tool);

/**
 * Claude Code's own tools that only look things up on the web, such as a cylinder's datasheet. They
 * read and change nothing on the computer, so they run without asking too. Kinora gets no other tool
 * of Claude Code's: it acts only inside the module, through the tool box.
 */
export const WEB_TOOLS = ["WebSearch", "WebFetch"];

type Vector = [number, number, number];
type ToolWords = { words: string; paths: string[]; box?: [Vector, Vector]; show?: TimelineShow; views?: SuggestedView[]; tour?: SuggestedTour };

/**
 * What a show tool shows on the timeline, when it fits: Claude may ask for a start before the cycle
 * or a step name no step can have. The tool box refuses those itself, and a run event must fit.
 */
const onTimeline = (show: TimelineShow): { show?: TimelineShow } => (TimelineShow.safeParse(show).success ? { show } : {});

/** The views `suggest_views` suggests, when they all fit: the tool box refuses the rest itself, and a run event must fit. */
function suggested(views: unknown): { views?: SuggestedView[] } {
  const read = SuggestedViews.safeParse(views);
  return read.success ? { views: read.data } : {};
}

/** The tour `suggest_tour` suggests, when it fits, as the views are. */
function suggestedTour(shots: unknown): { tour?: SuggestedTour } {
  const read = SuggestedTour.safeParse(shots);
  return read.success ? { tour: read.data } : {};
}

/** A number of seconds as the chat writes it: "1.25", not "1.250". */
const secondsOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : undefined);

/** Plain words for one tool use, and the parts or the space it looks at, so the page and the camera can follow. */
export function toolWords(name: string, input: Record<string, unknown>): ToolWords {
  const path = typeof input.path === "string" ? input.path : undefined;
  const part = path?.split("/").at(-1)?.replace(/:\d+$/, "");
  switch (name.startsWith(PREFIX) ? name.slice(PREFIX.length) : name) {
    case "overview":
      return { words: "Looking at the whole machine", paths: [] };
    case "list_children":
      return { words: `Looking inside ${part}`, paths: path ? [path] : [] };
    case "part_info":
      return { words: `Looking at ${part}`, paths: path ? [path] : [] };
    case "search_parts":
      return { words: `Searching for "${String(input.text)}"`, paths: [] };
    case "parts_in_region": {
      const box = [input.low, input.high];
      const isVector = (v: unknown): v is Vector => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number");
      return { words: "Looking at the parts in one place", paths: [], ...(box.every(isVector) && { box: box as [Vector, Vector] }) };
    }
    case "ask_engineer":
      return { words: "Asking you a question", paths: [] };
    case "submit_proposal":
      return { words: "Handing in what moves", paths: [] };
    case "cycle":
      return { words: "Reading the cycle", paths: [] };
    case "change_steps": {
      const count = Array.isArray(input.changes) ? input.changes.length : 1;
      return { words: count === 1 ? "Changing a step" : `Changing ${count} steps`, paths: [] };
    }
    case "add_step":
      return { words: "Adding a step", paths: [] };
    case "remove_step":
      return { words: `Removing step ${String(input.step)}`, paths: [] };
    case "change_group": {
      const id = String(input.id);
      const change = input.change && typeof input.change === "object" ? input.change : {};
      // The first field names the group; the rest say "it".
      const what = Object.entries(GROUP_FIELD_WORDS).filter(([key]) => key in change).map(([, words], at) => words(at === 0 ? id : "it"));
      return { words: `Changing ${what.join(" and ") || id}`, paths: [] };
    }
    case "ask_to_change_approved":
      return { words: "Asking to change a step you approved", paths: [] };
    case "play": {
      const from = secondsOf(input.start) ?? 0;
      const to = secondsOf(input.end);
      return { words: to === undefined ? `Playing the cycle from ${from} s` : `Playing ${from} to ${to} s of the cycle`, paths: [], ...onTimeline({ from, ...(to !== undefined && { to }) }) };
    }
    case "select_steps": {
      const steps = Array.isArray(input.steps) ? input.steps.filter((step): step is string => typeof step === "string") : [];
      return { words: `Choosing ${steps.length === 1 ? `step ${steps[0]}` : `${steps.length} steps`} on the timeline`, paths: [], ...onTimeline({ steps }) };
    }
    case "propose_see_through": {
      const parts = Array.isArray(input.parts) ? input.parts.filter((part): part is string => typeof part === "string" && part.length > 0) : [];
      return { words: `Naming what hides step ${String(input.step)}`, paths: parts };
    }
    case "suggest_views": {
      const count = Array.isArray(input.views) ? input.views.length : 0;
      return { words: count === 1 ? "Suggesting a view" : `Suggesting ${count} views`, paths: [], ...suggested(input.views) };
    }
    case "tour_guide":
      return { words: "Planning the tour", paths: [] };
    case "suggest_tour": {
      const count = Array.isArray(input.shots) ? input.shots.length : 0;
      return { words: `Suggesting a tour of ${count} shots`, paths: [], ...suggestedTour(input.shots) };
    }
    case "WebSearch":
      return { words: typeof input.query === "string" && input.query.trim() ? `Searching the web for ${input.query.trim()}` : "Searching the web", paths: [] };
    case "WebFetch":
      return { words: `Reading ${siteOf(input.url)}`, paths: [] };
    default:
      return { words: `Using ${name}`, paths: [] };
  }
}

/** The site of a web address, such as "example.com" for "https://www.example.com/products/…", or "a web page" when it isn't one. */
function siteOf(url: unknown): string {
  try {
    return new URL(String(url)).hostname.replace(/^www\./, "") || "a web page";
  } catch {
    return "a web page";
  }
}

/** How a run ended, from Claude Code's last message. */
export type Ending = { end: RunEnd; message?: string };

/**
 * Turns what Claude Code sends into Kinemate's run events, one message at a time. It keeps the
 * tokens so far, the plan's usage limit and the tool uses that haven't ended.
 */
export class RunReader {
  /**
   * `resumed` is the session the run goes on from, so only a new one is told. `before` is what that
   * session cost so far: Claude Code counts a resumed session's earlier turns in its totals too.
   */
  private readonly session: { resumed?: string; before?: SessionTotal };
  constructor(session: { resumed?: string; before?: SessionTotal } = {}) {
    this.session = session;
  }

  /** Tokens by the API message they came with: Claude Code repeats a message's usage with each of its parts. */
  private usage = new Map<string, { model: string; tokens: Tokens }>();
  private open = new Set<string>();
  /** The tool uses that hand in a proposal. */
  private handIns = new Set<string>();
  private exact?: { usd: number; byModel: Map<string, Tokens> };
  limit?: PlanLimit;
  /** Set when Claude Code has said how the run ended, or that the tool box didn't start. */
  ending?: Ending;

  read(message: SDKMessage): RunEvent[] {
    switch (message.type) {
      case "system":
        if (message.subtype === "init") {
          const toolbox = message.mcp_servers.find((server) => server.name === TOOLBOX);
          if (toolbox?.status !== "connected") this.ending = { end: "failed", message: `The tool box didn't start (${toolbox?.status ?? "missing"}).` };
          if (message.session_id && message.session_id !== this.session.resumed) return [{ type: "session", id: message.session_id }];
        }
        return [];
      case "assistant":
        return this.assistant(message);
      case "user": {
        const content = message.message.content;
        if (!Array.isArray(content)) return [];
        return content.flatMap((block): RunEvent[] => {
          if (block.type !== "tool_result" || !this.open.delete(block.tool_use_id)) return [];
          if (block.is_error !== true) return [{ type: "tool-end", id: block.tool_use_id, failed: false }];
          const why = resultText(block.content);
          return [{ type: "tool-end", id: block.tool_use_id, failed: true, ...(why && { why }) }];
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

  /** True when tool use `id` hands in a proposal: a whole one, or a change to single steps. */
  handsIn(id: string): boolean {
    return this.handIns.has(id);
  }

  /** Ends every tool use still open, as failed: the run ended in the middle of it. */
  closeOpen(): RunEvent[] {
    const ends: RunEvent[] = [...this.open].map((id) => ({ type: "tool-end", id, failed: true }));
    this.open.clear();
    return ends;
  }

  private assistant(message: Extract<SDKMessage, { type: "assistant" }>): RunEvent[] {
    const events: RunEvent[] = [];
    for (const block of message.message.content) {
      if (block.type === "text" && block.text.trim()) events.push({ type: "text", text: block.text });
      if (block.type === "tool_use") {
        this.open.add(block.id);
        if (HAND_INS.has(block.name)) this.handIns.add(block.id);
        const { show, views, tour, ...said } = toolWords(block.name, block.input as Record<string, unknown>);
        // Only the tool box's own tools reach the timeline, the views and the tour: the name alone could be any tool's.
        const ours = block.name.startsWith(PREFIX);
        events.push({ type: "tool", id: block.id, ...said, ...(show && ours && { show }), ...(views && ours && { views }), ...(tour && ours && { tour }) });
      }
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
    else this.ending = { end: "failed", message: said || "Claude Code stopped with an error." };
    const session: RunEvent[] = message.session_id ? [{ type: "session", id: message.session_id, total: { usd: total.usd, models: Object.fromEntries(total.byModel) } }] : [];
    return [{ type: "cost", ...this.cost() }, ...session];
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
