import { type RunEvent, type SuggestedView, SuggestedViews, SuggestedTour, TimelineShow } from "@kinemate/schema";
import { listText, t } from "@kinemate/words";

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
  "hide_in_tour",
  "answer_question",
];

/** The tools that may hand in a draft: a proposal, or a change to steps or groups of the cycle. A part of a big proposal writes none yet. */
const HAND_INS = new Set(["submit_proposal", "change_steps", "change_group"]);

/**
 * A tool as the shared run knows it. `toolbox`: one of the tool box's, by its own name. `web`: a tool
 * of the program's that only looks things up on the web, such as a cylinder's datasheet, by the name
 * Kinemate gives it: `web_search` or `web_fetch`. It changes nothing on the computer, so it runs
 * without asking too. `other`: any other tool of the program's, by the program's own name. Kinora
 * should get none: it acts only inside the module, through the tool box. Only the adapter can tell
 * which: a name alone could be any tool's.
 */
export type Tool = { name: string; kind: "toolbox" | "web" | "other" };

/** True when `tool` runs without asking the engineer, unless they chose Ask first. */
export function runsWithoutAsking(tool: Tool): boolean {
  return tool.kind !== "other";
}

/** True when `tool` hands in motion: a whole draft, or a change to it. */
export const handsInMotion = (tool: Tool) => tool.kind === "toolbox" && HAND_INS.has(tool.name);

/** Each field change_group may set, as the chat says it. */
const GROUP_FIELDS = ["on", "carries", "startsAt", "spins", "drivenBy", "pinnedTo", "speed", "copies"] as const;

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

/** How many things a list names. One that can't be read counts as one. */
const lengthOf = (list: unknown, unread = 1) => (Array.isArray(list) ? list.length : unread);

/** The paths in a list, without what can't be one. */
const pathsIn = (list: unknown): string[] => (Array.isArray(list) ? list.filter((path): path is string => typeof path === "string" && path.length > 0) : []);

/** A number of seconds as the chat writes it: "1.25", not "1.250". */
const secondsOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : undefined);

/** What a call of `change_steps` does: it may repeat, add, change and remove steps, belts, groups and stations at once. */
function stepWords({ changes, add, remove, repeat, belts, groups, stations }: Record<string, unknown>): string {
  if (repeat && typeof repeat === "object" && "rounds" in repeat) return t("ai.doing.repeatingSteps", { count: lengthOf(repeat.rounds) });
  const [changed, added, removed] = [changes, add, remove].map((list) => lengthOf(list, 0));
  const named = (list: unknown, key: string) => (Array.isArray(list) ? list.flatMap((one: unknown) => (one && typeof one === "object" && key in one ? [String((one as Record<string, unknown>)[key])] : [])) : []);
  const things = [...named(belts, "id"), ...named(groups, "id"), ...named(stations, "name")];
  const count = changed! + added! + removed!;
  // What goes may be a step, a group or a belt, so it is no step of a count of steps.
  if (removed! > 0 && (count > removed! || things.length > 0)) return t("ai.doing.changingMotion");
  if (count === 0 && things.length > 0) return t("ai.doing.changing", { what: listText(things) });
  if (things.length === 0 && count > 0 && count === added) return t("ai.doing.addingSteps", { count });
  if (removed! > 0) return t("ai.doing.removing", { count });
  return t("ai.doing.changingSteps", { count: count || 1 });
}

/**
 * Plain words for one tool use, and the parts or the space it looks at, so the page and the camera
 * can follow. `name` is the tool box's name for its own tools, or `web_search` or `web_fetch`.
 */
export function toolWords(name: string, input: Record<string, unknown>): ToolWords {
  const path = typeof input.path === "string" ? input.path : undefined;
  const part = path?.split("/").at(-1)?.replace(/:\d+$/, "") ?? "";
  switch (name) {
    case "overview":
      return { words: t("ai.doing.overview"), paths: [] };
    // The tool box refuses a call with no part itself.
    case "list_children":
      return { words: t("ai.doing.lookingInside", { part }), paths: path ? [path] : [] };
    case "part_info":
      return { words: t("ai.doing.lookingAt", { part }), paths: path ? [path] : [] };
    case "search_parts":
      return { words: t("ai.doing.searching", { words: String(input.text) }), paths: [] };
    case "parts_in_region": {
      const box = [input.low, input.high];
      const isVector = (v: unknown): v is Vector => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number");
      return { words: t("ai.doing.onePlace"), paths: [], ...(box.every(isVector) && { box: box as [Vector, Vector] }) };
    }
    case "ask_engineer":
      return { words: t("ai.doing.asking"), paths: [] };
    case "submit_proposal":
      return { words: t(input.more ? "ai.doing.handingInParts" : "ai.doing.handingIn"), paths: [] };
    case "cycle":
      return { words: t("ai.doing.readingCycle"), paths: [] };
    case "change_steps":
      return { words: stepWords(input), paths: [] };
    case "change_group": {
      const id = String(input.id);
      const change = input.change && typeof input.change === "object" ? input.change : {};
      // The first field names the group; the rest say "it".
      const what = GROUP_FIELDS.filter((field) => field in change).map((field, at) => t(`ai.group.${field}`, { id: at === 0 ? id : t("ai.group.it") }));
      return { words: t("ai.doing.changing", { what: listText(what) || id }), paths: [] };
    }
    case "ask_to_change_approved":
      return { words: t("ai.doing.askingApproved"), paths: [] };
    case "play": {
      const from = secondsOf(input.start) ?? 0;
      const to = secondsOf(input.end);
      return { words: to === undefined ? t("ai.doing.playingFrom", { from }) : t("ai.doing.playing", { from, to }), paths: [], ...onTimeline({ from, ...(to !== undefined && { to }) }) };
    }
    case "select_steps": {
      const steps = Array.isArray(input.steps) ? input.steps.filter((step): step is string => typeof step === "string") : [];
      return { words: steps.length === 1 ? t("ai.doing.choosingStep", { step: steps[0]! }) : t("ai.doing.choosingSteps", { count: steps.length }), paths: [], ...onTimeline({ steps }) };
    }
    case "propose_see_through": {
      const parts = pathsIn(input.parts);
      return { words: t("ai.doing.namingHides", { step: String(input.step) }), paths: parts };
    }
    case "suggest_views": {
      return { words: t("ai.doing.suggestingViews", { count: lengthOf(input.views, 0) }), paths: [], ...suggested(input.views) };
    }
    case "tour_guide":
      return { words: t("ai.doing.planningTour"), paths: [] };
    case "suggest_tour": {
      return { words: t("ai.doing.suggestingTour", { count: lengthOf(input.shots, 0) }), paths: [], ...suggestedTour(input.shots) };
    }
    case "camera_line":
      return { words: t("ai.doing.readingCamera"), paths: [] };
    case "change_shots":
      return { words: t("ai.doing.changingShots", { count: lengthOf(input.changes) }), paths: [] };
    case "add_shot":
      return { words: t("ai.doing.addingShot"), paths: [] };
    case "remove_shot":
      return { words: t("ai.doing.removingShot"), paths: [] };
    case "hide_in_tour":
      // No paths: the view would go to those parts, away from the film you are asked about.
      return { words: t("ai.doing.hidingParts"), paths: [] };
    case "web_search":
      return { words: typeof input.query === "string" && input.query.trim() ? t("ai.doing.searchingWebFor", { words: input.query.trim() }) : t("ai.doing.searchingWeb"), paths: [] };
    case "web_fetch": {
      const site = siteOf(input.url);
      return { words: site ? t("ai.doing.reading", { site }) : t("ai.doing.readingPage"), paths: [] };
    }
    default:
      return { words: t("ai.doing.using", { tool: name }), paths: [] };
  }
}

/** The site of a web address, such as "example.com" for "https://www.example.com/products/…", or nothing when it isn't one. */
function siteOf(url: unknown): string | undefined {
  try {
    return new URL(String(url)).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

/**
 * The tool uses of one start of the program: which are open, and which hand in a draft. Every
 * adapter's reader tells it each use and each result, and it gives the run events for them.
 */
export class ToolUses {
  private open = new Set<string>();
  /** The tool box's own tools, by the id of their use. */
  private ours = new Map<string, string>();
  private handIns = new Set<string>();

  /** The `tool` event for a tool use that starts. Only the tool box's own tools reach the timeline, the views and the tour. */
  start(id: string, tool: Tool, input: Record<string, unknown>): RunEvent {
    this.open.add(id);
    const ours = tool.kind === "toolbox";
    if (ours) this.ours.set(id, tool.name);
    if (handsInMotion(tool)) this.handIns.add(id);
    const { show, views, tour, ...said } = toolWords(tool.name, input);
    return { type: "tool", id, tool: tool.name, ...said, ...(show && ours && { show }), ...(views && ours && { views }), ...(tour && ours && { tour }) };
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

  /** The tool of the tool box that use `id` is of, or undefined for a tool of the program's. */
  toolboxTool(id: string): string | undefined {
    return this.ours.get(id);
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
