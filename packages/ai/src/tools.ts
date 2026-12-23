import { type RunEvent, type SuggestedView, SuggestedViews, SuggestedTour, TimelineShow } from "@kinemate/schema";

/**
 * The tool box's name as an MCP server. A program may put it in front of the tool names, as Claude
 * Code does (`mcp__kinemate__overview`): its adapter takes it off again.
 */
export const TOOLBOX = "kinemate";

/** The tool box's tools, by their own names, all allowed without asking. */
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
  "camera_line",
  "change_shots",
  "add_shot",
  "remove_shot",
];

/**
 * The program's own tools that only look things up on the web, such as a cylinder's datasheet, by
 * the names Kinemate gives them. Each adapter maps its program's names to these. They read and
 * change nothing on the computer, so they run without asking too. Kinora gets no other tool of the
 * program's: it acts only inside the module, through the tool box.
 */
export const WEB_TOOLS = ["web_search", "web_fetch"];

/** The tools that hand in a draft: a whole proposal, or a change to single steps or one group of the cycle. */
const HAND_INS = new Set(["submit_proposal", "change_steps", "add_step", "remove_step", "change_group"]);

/**
 * A tool as the shared run knows it. `toolbox`: one of the tool box's, by its own name. `web`: a web
 * tool, by its name in `WEB_TOOLS`. `other`: any other tool of the program's, by the program's own
 * name. Only the adapter can tell which: a name alone could be any tool's.
 */
export type Tool = { name: string; kind: "toolbox" | "web" | "other" };

/** True when `tool` runs without asking the engineer, unless they chose Ask first. */
export function runsWithoutAsking(tool: Tool): boolean {
  return tool.kind !== "other";
}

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

type Vector = [number, number, number];
type ToolWords = { words: string; paths: string[]; box?: [Vector, Vector]; show?: TimelineShow; views?: SuggestedView[]; tour?: SuggestedTour };

/**
 * What a show tool shows on the timeline, when it fits: Kinora may ask for a start before the cycle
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

/** `doing` and how many of `thing` the list `changes` names: "Changing a step", "Changing 3 steps". */
function counted(changes: unknown, doing: string, thing: string): string {
  const count = Array.isArray(changes) ? changes.length : 1;
  return count === 1 ? `${doing} a ${thing}` : `${doing} ${count} ${thing}s`;
}

/** A number of seconds as the chat writes it: "1.25", not "1.250". */
const secondsOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : undefined);

/**
 * Plain words for one tool use, and the parts or the space it looks at, so the page and the camera
 * can follow. `name` is the tool box's name for its own tools, or a name in `WEB_TOOLS`.
 */
export function toolWords(name: string, input: Record<string, unknown>): ToolWords {
  const path = typeof input.path === "string" ? input.path : undefined;
  const part = path?.split("/").at(-1)?.replace(/:\d+$/, "");
  switch (name) {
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
    case "change_steps":
      return { words: counted(input.changes, "Changing", "step"), paths: [] };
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
    case "camera_line":
      return { words: "Reading the camera line", paths: [] };
    case "change_shots":
      return { words: counted(input.changes, "Changing", "shot"), paths: [] };
    case "add_shot":
      return { words: "Adding a shot", paths: [] };
    case "remove_shot":
      return { words: "Removing a shot", paths: [] };
    case "web_search":
      return { words: typeof input.query === "string" && input.query.trim() ? `Searching the web for ${input.query.trim()}` : "Searching the web", paths: [] };
    case "web_fetch":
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

/**
 * The tool uses of one start of the program: which are open, and which hand in a draft. Every
 * adapter's reader tells it each use and each result, and it gives the run events for them.
 */
export class ToolUses {
  private open = new Set<string>();
  private handIns = new Set<string>();

  /** The `tool` event for a tool use that starts. Only the tool box's own tools reach the timeline, the views and the tour. */
  start(id: string, tool: Tool, input: Record<string, unknown>): RunEvent {
    this.open.add(id);
    const ours = tool.kind === "toolbox";
    if (ours && HAND_INS.has(tool.name)) this.handIns.add(id);
    const { show, views, tour, ...said } = toolWords(tool.name, input);
    return { type: "tool", id, ...said, ...(show && ours && { show }), ...(views && ours && { views }), ...(tour && ours && { tour }) };
  }

  /** The `tool-end` event for a tool use that ended, or none when it isn't open. `why` is what a failed tool said. */
  end(id: string, failed: boolean, why?: string): RunEvent[] {
    if (!this.open.delete(id)) return [];
    if (!failed) return [{ type: "tool-end", id, failed: false }];
    return [{ type: "tool-end", id, failed: true, ...(why && { why }) }];
  }

  /** True while tool use `id` is open: it started and hasn't ended. */
  isOpen(id: string): boolean {
    return this.open.has(id);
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
}
