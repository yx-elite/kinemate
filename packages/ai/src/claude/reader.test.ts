import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { estimateUsd } from "./prices.ts";
import { toolWords } from "../tools.ts";
import { RunReader, toolOf } from "./reader.ts";

const message = (fields: object) => fields as SDKMessage;
const OPUS = "claude-opus-5-5";

function turn(id: string, content: object[], usage = { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }) {
  return message({ type: "assistant", message: { id, model: OPUS, content, usage }, parent_tool_use_id: null });
}

function result(fields: object) {
  return message({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0.5, modelUsage: {}, result: "Handed in.", ...fields });
}

describe("the price list", () => {
  it("gives what Claude Code said a real run cost", () => {
    const tokens = { in: 20, out: 6313, cacheRead: 120_172, cacheWrite: 22_668 };
    expect(estimateUsd(new Map([[OPUS, tokens]]))).toBeCloseTo(0.3317184, 9);
  });
});

describe("tool words", () => {
  it("names the part a tool looks at, and the space", () => {
    expect(toolWords("list_children", { path: "Line/Stopper Unit (SUB):2" })).toEqual({
      words: "Looking inside Stopper Unit (SUB)",
      paths: ["Line/Stopper Unit (SUB):2"],
    });
    expect(toolWords("parts_in_region", { low: [0, 0, 0], high: [1, 2, 3] })).toEqual({
      words: "Looking at the parts in one place",
      paths: [],
      box: [
        [0, 0, 0],
        [1, 2, 3],
      ],
    });
    expect(toolWords("search_parts", { text: "cylinder" }).words).toBe('Searching for "cylinder"');
  });

  it("says what a web search looks for and which site a page is on", () => {
    expect(toolWords("web_search", { query: " AB32-25 cylinder " })).toEqual({ words: "Searching the web for AB32-25 cylinder", paths: [] });
    expect(toolWords("web_search", {}).words).toBe("Searching the web");
    expect(toolWords("web_fetch", { url: "https://www.example.com/cylinders/ab32?x=1", prompt: "stroke" }).words).toBe("Reading example.com");
    expect(toolWords("web_fetch", { url: "not a page" }).words).toBe("Reading a web page");
  });
});

describe("Claude Code's tool names", () => {
  it("become the tool box's own names and Kinemate's web names; any other keeps Claude Code's", () => {
    expect(toolOf("mcp__kinemate__part_info")).toEqual({ name: "part_info", kind: "toolbox" });
    expect(toolOf("WebSearch")).toEqual({ name: "web_search", kind: "web" });
    expect(toolOf("WebFetch")).toEqual({ name: "web_fetch", kind: "web" });
    expect(toolOf("Bash")).toEqual({ name: "Bash", kind: "other" });
    // A name the tool box doesn't have, and one without the prefix, are no tool box tools.
    expect(toolOf("mcp__kinemate__format_disk")).toEqual({ name: "mcp__kinemate__format_disk", kind: "other" });
    expect(toolOf("play")).toEqual({ name: "play", kind: "other" });
  });

  it("are web tools only by their own names, never by what every object has", () => {
    for (const name of ["toString", "constructor", "__proto__", "hasOwnProperty"]) expect(toolOf(name)).toEqual({ name, kind: "other" });
  });
});

describe("the run reader", () => {
  it("counts a message's tokens once, though Claude Code repeats them with each part", () => {
    const reader = new RunReader();
    reader.read(turn("m1", [{ type: "text", text: "Looking" }]));
    reader.read(turn("m1", [{ type: "tool_use", id: "t1", name: "mcp__kinemate__overview", input: {} }]));
    reader.read(turn("m2", [{ type: "text", text: "Done" }]));
    expect(reader.cost()).toMatchObject({ tokens: { in: 20, out: 200 }, usdExact: false });
  });

  it("closes each tool use once, and those still open when the run ends as failed", () => {
    const reader = new RunReader();
    reader.read(turn("m1", [{ type: "tool_use", id: "t1", name: "mcp__kinemate__overview", input: {} }]));
    reader.read(turn("m2", [{ type: "tool_use", id: "t2", name: "mcp__kinemate__overview", input: {} }]));
    const ended = reader.read(message({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: true }] } }));
    expect(ended).toEqual([{ type: "tool-end", id: "t1", failed: true }]);
    expect(reader.tools.closeOpen()).toEqual([{ type: "tool-end", id: "t2", failed: true }]);
  });

  it("keeps why a tool failed, in the tool's own words", () => {
    const reader = new RunReader();
    reader.read(turn("m1", [{ type: "tool_use", id: "t1", name: "mcp__kinemate__submit_proposal", input: {} }]));
    const refused = [{ type: "text", text: "<tool_use_error>Not handed in. Fix these, then hand it in again:\n- Group \"lift\" has no parts.</tool_use_error>" }];
    const ended = reader.read(message({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: true, content: refused }] } }));
    expect(ended).toEqual([{ type: "tool-end", id: "t1", failed: true, why: 'Not handed in. Fix these, then hand it in again:\n- Group "lift" has no parts.' }]);
  });

  it("counts a whole proposal and a change to single steps as hand-ins, and says each in plain words", () => {
    const reader = new RunReader();
    const tools = ["submit_proposal", "change_steps", "change_group", "cycle", "ask_to_change_approved"];
    tools.forEach((tool, at) => reader.read(turn(`m${at}`, [{ type: "tool_use", id: `t${at}`, name: `mcp__kinemate__${tool}`, input: {} }])));
    expect(tools.map((_, at) => reader.tools.handsIn(`t${at}`))).toEqual([true, true, true, false, false]);
    expect(toolWords("submit_proposal", { proposal: {} }).words).toBe("Submitting the detected motion");
    expect(toolWords("submit_proposal", { proposal: {}, more: true }).words).toBe("Submitting the motion in parts");
    const steps = (input: Record<string, unknown>) => toolWords("change_steps", input).words;
    expect(steps({ changes: [{}, {}] })).toBe("Changing 2 steps");
    expect(steps({ add: [{}] })).toBe("Adding a step");
    expect(steps({ add: [{}, {}], changes: [] })).toBe("Adding 2 steps");
    // It may be a step, a group or a belt.
    expect(steps({ remove: ["lift"] })).toBe("Removing an item from the motion");
    expect(steps({ remove: ["lift", "s1"] })).toBe("Removing 2 items from the motion");
    expect(steps({ changes: [{}], add: [{}], remove: ["s1"], groups: [{ id: "lift" }] })).toBe("Changing the motion");
    expect(steps({ changes: [{}], add: [{}], groups: [{ id: "lift" }] })).toBe("Changing 2 steps");
    expect(steps({ groups: [{ id: "lift" }], belts: [{ id: "top" }] })).toBe("Changing top and lift");
    expect(steps({ stations: [{ name: "Outfeed", at: [100, 0, 0] }] })).toBe("Changing Outfeed");
    expect(steps({ repeat: { first: "a", last: "b", rounds: [{}, {}, {}, {}] } })).toBe("Repeating steps for 4 more rounds");
    expect(toolWords("ask_to_change_approved", {}).words).toBe("Asking to change a step you approved");
    const group = (id: string, change: object) => toolWords("change_group", { id, change }).words;
    expect(group("top", { on: "lift" })).toBe("Changing what top is mounted on");
    expect(group("popup", { carries: null })).toBe("Changing what popup carries");
    expect(group("arm", { on: "lift", carries: { from: 1 } })).toBe("Changing what arm is mounted on and what it carries");
    expect(group("top", { speed: 200 })).toBe("Changing the speed of top");
    expect(group("stop1", { startsAt: 20, spins: null })).toBe("Changing where stop1 starts and whether it rotates continuously");
    expect(group("pulley", { drivenBy: { belt: "top", diameter: 50 } })).toBe("Changing what drives pulley");
    expect(group("pallet1", { copies: [] })).toBe("Changing the copies of pallet1");
    expect(group("arm", {})).toBe("Changing arm");
  });

  it("tells the page what play and select_steps show on the timeline, and follows the parts a see-through proposal names", () => {
    const reader = new RunReader();
    const [played] = reader.read(turn("m1", [{ type: "tool_use", id: "t1", name: "mcp__kinemate__play", input: { start: 1.234, end: 3 } }]));
    expect(played).toMatchObject({ type: "tool", words: "Playing 1.23 to 3 s of the cycle", show: { from: 1.23, to: 3 } });
    const [chose] = reader.read(turn("m2", [{ type: "tool_use", id: "t2", name: "mcp__kinemate__select_steps", input: { steps: ["lift", "drop"] } }]));
    expect(chose).toMatchObject({ words: "Choosing 2 steps on the timeline", show: { steps: ["lift", "drop"] } });
    expect(toolWords("select_steps", { steps: ["lift"] }).words).toBe("Choosing step lift on the timeline");
    expect(toolWords("play", {}).show).toEqual({ from: 0 });
    expect(toolWords("propose_see_through", { step: "lift", parts: ["Line/Guard:1"] })).toEqual({ words: "Naming what hides step lift", paths: ["Line/Guard:1"] });
    // To hide a part in the film is no look at it: the view stays on the film you are asked about.
    expect(toolWords("hide_in_tour", { hide: ["Line/Guard:1"], show: ["Line/Door:1"] }).paths).toEqual([]);
    // What doesn't fit the timeline, such as a start before the cycle or a step name with spaces, shows nothing there.
    const [early] = reader.read(turn("m4", [{ type: "tool_use", id: "t4", name: "mcp__kinemate__play", input: { start: -1 } }]));
    expect(early).toMatchObject({ type: "tool", words: "Playing the cycle from -1 s" });
    expect(early).not.toHaveProperty("show");
    expect(toolWords("select_steps", { steps: ["Lift Up"] })).not.toHaveProperty("show");
    expect(toolWords("propose_see_through", { step: "lift", parts: [""] }).paths).toEqual([]);
    // Another tool of the same name never reaches the timeline.
    const [other] = reader.read(turn("m3", [{ type: "tool_use", id: "t3", name: "play", input: { start: 1 } }]));
    expect(other).not.toHaveProperty("show");
  });

  it("hands the page the views suggest_views suggests, only when they all fit", () => {
    const reader = new RunReader();
    const view = { name: "Infeed", parts: ["Line/Stopper:1"], from: [1, -1, 1] };
    const [suggested] = reader.read(turn("m1", [{ type: "tool_use", id: "t1", name: "mcp__kinemate__suggest_views", input: { views: [view, { ...view, name: "Lift", cut: true }] } }]));
    expect(suggested).toMatchObject({ type: "tool", words: "Suggesting 2 views", paths: [], views: [view, { ...view, name: "Lift", cut: true }] });
    expect(toolWords("suggest_views", { views: [view] }).words).toBe("Suggesting a view");
    // A view the tool box will refuse, such as one from no side, offers nothing.
    expect(toolWords("suggest_views", { views: [{ ...view, from: [0, 0, 0] }] })).not.toHaveProperty("views");
    const [other] = reader.read(turn("m2", [{ type: "tool_use", id: "t2", name: "suggest_views", input: { views: [view] } }]));
    expect(other).not.toHaveProperty("views");
  });

  it("hands the page the tour suggest_tour suggests, only when it fits", () => {
    const reader = new RunReader();
    const whole = { title: "The whole line", from: [1, 1, 1], move: "orbit", seconds: 6 };
    const stopper = { title: "Stopper", words: "It holds each pallet.", parts: ["Line/Stopper:1"], from: [1, -1, 1], move: "push", step: "stop", seconds: 4 };
    const [suggested] = reader.read(turn("m1", [{ type: "tool_use", id: "t1", name: "mcp__kinemate__suggest_tour", input: { shots: [whole, stopper] } }]));
    expect(suggested).toMatchObject({ type: "tool", words: "Suggesting a tour of 2 shots", paths: [], tour: [whole, stopper] });
    // A tour the tool box will refuse, such as one shot alone or a move it has no name for, offers nothing.
    expect(toolWords("suggest_tour", { shots: [whole] })).not.toHaveProperty("tour");
    expect(toolWords("tour_guide", {})).toEqual({ words: "Planning the tour", paths: [] });
    expect(toolWords("suggest_tour", { shots: [whole, { ...stopper, move: "zoom" }] })).not.toHaveProperty("tour");
    const [other] = reader.read(turn("m2", [{ type: "tool_use", id: "t2", name: "suggest_tour", input: { shots: [whole, stopper] } }]));
    expect(other).not.toHaveProperty("tour");
  });

  it("stops the run when the tool box didn't connect", () => {
    const reader = new RunReader();
    reader.read(message({ type: "system", subtype: "init", mcp_servers: [{ name: "kinemate", status: "failed" }] }));
    expect(reader.ending).toEqual({ end: "failed", message: "Kinora's tools didn't start. Restart Kinemate. If it happens again, install it again." });
    expect(reader.noToolbox).toBe("failed");
  });

  it("reads the plan's usage from the window the event names, then the fullest, then `utilization`", () => {
    const reader = new RunReader();
    const resetsAt = 1_800_000_000;
    const windows = { five_hour: { utilization: 0.04, resetsAt, status: "allowed" }, seven_day: { utilization: 0.57, resetsAt, status: "allowed" } };
    const read = (info: object) => reader.read(message({ type: "rate_limit_event", rate_limit_info: info }));
    expect(read({ status: "allowed", rateLimitType: "five_hour", unifiedWindows: windows })).toMatchObject([{ window: "five_hour", used: 0.04 }]);
    expect(read({ status: "allowed", unifiedWindows: windows })).toMatchObject([{ window: "seven_day", used: 0.57 }]);
    expect(read({ status: "allowed_warning", rateLimitType: "five_hour", utilization: 0.9, resetsAt })).toEqual([
      { type: "limit", window: "five_hour", used: 0.9, resetsAt: "2027-01-15T08:00:00.000Z", status: "allowed_warning" },
    ]);
    expect(read({ status: "allowed" })).toEqual([]);
    // Every window the event names goes along, shortest first, for the usage tracker.
    const [both] = read({ status: "allowed", rateLimitType: "five_hour", unifiedWindows: { seven_day: windows.seven_day, five_hour: windows.five_hour } });
    expect(both).toMatchObject({ window: "five_hour", windows: [{ window: "five_hour", used: 0.04 }, { window: "seven_day", used: 0.57, status: "allowed" }] });
    expect(read({ status: "rejected", rateLimitType: "five_hour", resetsAt })).toMatchObject([{ used: 1, status: "rejected" }]);
  });

  it("tells each ending from Claude Code's last message, and takes its own cost and tokens", () => {
    const ending = (fields: object, limited = false) => {
      const reader = new RunReader();
      if (limited) reader.read(message({ type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "five_hour" } }));
      reader.read(result(fields));
      return reader.ending;
    };
    expect(ending({})).toEqual({ end: "done" });
    expect(ending({ subtype: "error_max_budget_usd", is_error: true, errors: ["Reached maximum budget"] })).toEqual({ end: "spending-limit" });
    expect(ending({ is_error: true, result: "You've hit your limit" }, true)).toEqual({ end: "plan-limit", message: "You've hit your limit" });
    expect(ending({ subtype: "error_during_execution", is_error: true, errors: ["Boom"] })).toEqual({ end: "failed", message: "Boom" });

    const reader = new RunReader();
    const used = { inputTokens: 20, outputTokens: 6313, cacheReadInputTokens: 120_172, cacheCreationInputTokens: 22_668 };
    reader.read(result({ total_cost_usd: 0.3317184, modelUsage: { [OPUS]: used } }));
    expect(reader.cost()).toEqual({ tokens: { in: 20, out: 6313, cacheRead: 120_172, cacheWrite: 22_668 }, usd: 0.3317184, usdExact: true });
  });

  it("tells a new session when it starts, but not one it resumed", () => {
    const init = (session_id: string) => message({ type: "system", subtype: "init", session_id, mcp_servers: [{ name: "kinemate", status: "connected" }] });
    expect(new RunReader().read(init("s-new"))).toEqual([{ type: "session", id: "s-new" }]);
    expect(new RunReader({ resumed: "s-old" }).read(init("s-old"))).toEqual([]);
  });

  it("counts only what a resumed run added to the session's totals, and all of it when Claude Code counted again from nothing", () => {
    const before = { usd: 0.3, models: { [OPUS]: { in: 10, out: 100, cacheRead: 1000, cacheWrite: 0 } } };
    const used = (times: number) => ({ inputTokens: 10 * times, outputTokens: 100 * times, cacheReadInputTokens: 1000 * times, cacheCreationInputTokens: 0 });
    const read = (total: number, times: number) => {
      const reader = new RunReader({ resumed: "s1", before });
      reader.read(turn("m1", [{ type: "text", text: "Again" }], { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 }));
      reader.read(result({ session_id: "s1", total_cost_usd: total, modelUsage: { [OPUS]: used(times) } }));
      return { cost: reader.cost(), counted: reader.counted };
    };
    const resumed = read(0.6, 2);
    expect(resumed.cost).toEqual({ tokens: { in: 10, out: 100, cacheRead: 1000, cacheWrite: 0 }, usd: expect.closeTo(0.3, 9), usdExact: true });
    // The session's own total goes along, for the next turn.
    expect(resumed.counted).toEqual({ id: "s1", total: { usd: 0.6, models: { [OPUS]: { in: 20, out: 200, cacheRead: 2000, cacheWrite: 0 } } } });
    // Claude Code didn't keep the totals: what it says is this run's alone.
    expect(read(0.3, 1).cost).toMatchObject({ tokens: { in: 10, out: 100, cacheRead: 1000 }, usd: 0.3 });
  });
});
