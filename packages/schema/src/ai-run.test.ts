import { describe, expect, it } from "vitest";
import { ChatHead, Proposal, proposalProblems, RunEvent, ToolboxRequest, UsageLine } from "./ai-run.ts";

const evidence = { evidence: "A rod in a pneumatic body, 25 mm free above it", sure: "high" } as const;
const conveyor = {
  belts: [{ id: "top", name: "Upper belt", parts: ["Conveyor/Belt Module (SUB):1/Timing Belt 60:1"], direction: [-1, 0, 0], surface: 900, ...evidence }],
  groups: [
    { id: "stop1", name: "Stopper 1", kind: "slide", parts: ["Conveyor/Stopper Unit (SUB):1/Stopper Rod:1"], axis: [0, 1, 0], travel: 20, modelledAt: 20, ...evidence },
    { id: "arm", name: "Arm", kind: "turn", parts: ["Conveyor/Arm:1"], axis: [0, 0, 1], origin: [10, 0, 0], travel: 90, modelledAt: 0, ...evidence },
    { id: "pallets", name: "Pallets", kind: "carried", parts: ["Conveyor/Pallet (SUB):1"], on: "top", ...evidence },
  ],
  stations: [{ name: "Station 1", at: [1000, 900, 0] }],
  cycle: [
    { id: "s1", do: "run", belt: "top", start: { first: true }, time: 3, why: "Brings the pallet in" },
    { id: "s2", do: "move", group: "stop1", to: 0, start: { after: "s1", wait: 0.2 }, time: 0.3, why: "Lets the pallet go" },
    { id: "s3", do: "move", group: "arm", to: 90, start: { with: "s2" }, time: 1, why: "Swings out" },
  ],
};

/** The conveyor with one change, by a function that edits a deep copy. */
function changed(edit: (proposal: typeof conveyor) => void) {
  const copy = structuredClone(conveyor);
  edit(copy);
  return copy;
}

describe("Proposal", () => {
  it("takes belts, slides, turns, carried parts, stations and a drafted cycle", () => {
    expect(Proposal.parse(conveyor)).toEqual(conveyor);
    expect(proposalProblems(Proposal.parse(conveyor))).toEqual([]);
  });

  it("refuses shapes that can't be right: a zero direction, a turn without its centre, an empty part list, two start rules", () => {
    expect(Proposal.safeParse(changed((p) => (p.belts[0].direction = [0, 0, 0]))).success).toBe(false);
    expect(Proposal.safeParse(changed((p) => delete (p.groups[1] as { origin?: unknown }).origin)).success).toBe(false);
    expect(Proposal.safeParse(changed((p) => (p.groups[0].parts = []))).success).toBe(false);
    expect(Proposal.safeParse(changed((p) => (p.cycle[1].start = { after: "s1", with: "s1" } as never))).success).toBe(false);
  });

  it("names, in plain words, what doesn't fit together", () => {
    const problems = (edit: (proposal: typeof conveyor) => void) => proposalProblems(changed(edit) as Proposal);
    expect(problems((p) => (p.groups[2].id = "s1"))).toEqual(['The name "s1" is used twice.']);
    expect(problems((p) => ((p.groups[2] as { on: string }).on = "stop1"))).toEqual(['"pallets" rides on "stop1", which is no belt.']);
    expect(problems((p) => ((p.groups[0] as { modelledAt: number }).modelledAt = 30))).toEqual(['"stop1" is drawn at 30, past its travel of 20.']);
    expect(problems((p) => ((p.cycle[1] as { to: number }).to = 25))).toEqual(['Step "s2" moves "stop1" to 25, past its travel of 20.']);
    expect(problems((p) => ((p.cycle[1] as { group: string }).group = "pallets"))).toEqual(['Step "s2" moves "pallets", which is no slide or turn.']);
    expect(problems((p) => ((p.cycle[0] as { belt: string }).belt = "stop1"))).toEqual(['Step "s1" runs "stop1", which is no belt.']);
    expect(problems((p) => (p.cycle[2].start = { with: "s9" }))).toEqual(['Step "s3" waits for "s9", which is no step.']);
    expect(problems((p) => (p.cycle[0].start = { after: "s3" } as never))).toEqual(["Steps wait for each other in a loop: s1 → s3 → s2 → s1."]);
  });

  it("gives the same problems through parsing, so a bad proposal never parses", () => {
    expect(Proposal.safeParse(changed((p) => (p.groups[2].id = "s1"))).error?.issues.map((issue) => issue.message)).toEqual(['The name "s1" is used twice.']);
  });
});

describe("RunEvent", () => {
  it("takes each kind of event the page shows", () => {
    const cost = { tokens: { in: 20, out: 6313, cacheRead: 120172, cacheWrite: 22668 }, usd: 0.33, usdExact: true };
    for (const event of [
      { type: "text", text: "Looking at the stoppers" },
      { type: "tool", id: "t1", words: "Looking inside Stopper Unit", paths: ["Conveyor/Stopper Unit (SUB):1"], box: [[0, 0, 0], [10, 10, 10]] },
      { type: "tool-end", id: "t1", failed: false },
      { type: "question", id: "q1", question: "100 or 90 mm?", options: ["100 mm", "90 mm"] },
      { type: "answer", id: "q1", answer: null },
      { type: "permission", id: "a1", words: "Search the part list" },
      { type: "permitted", id: "a1", allow: true },
      { type: "proposal", proposal: "p001" },
      { type: "cost", ...cost, usdExact: false },
      { type: "limit", window: "five_hour", used: 0.42, resetsAt: "2026-12-20T15:00:00Z", status: "allowed" },
      { type: "end", end: "done", seconds: 62, ...cost },
    ]) expect(RunEvent.parse(event)).toEqual(event);
    expect(RunEvent.safeParse({ type: "end", end: "crashed", seconds: 1, tokens: cost.tokens, usd: 0, usdExact: false }).success).toBe(false);
    expect(RunEvent.safeParse({ type: "proposal", proposal: "1" }).success).toBe(false);
  });
});

describe("files on this computer", () => {
  const where = { workspace: { id: "w1", name: "Line A" }, module: { id: "infeed", name: "Infeed" } };

  it("keeps a usage line and a chat file's first line", () => {
    const tokens = { in: 1, out: 2, cacheRead: 3, cacheWrite: 4 };
    const usage = { format: 1, at: "2026-12-20T10:15:02Z", ...where, adapter: "claude-code", model: "claude-opus-5-5", tokens, usd: 0.33, usdExact: true, models: { "claude-opus-5-5": tokens }, seconds: 62, ended: "done" };
    expect(UsageLine.parse(usage)).toEqual(usage);
    const head = { format: 1, startedAt: "2026-12-20T10:14:00Z", ...where, revision: "rev01", hint: "", adapter: "api-key", model: "claude-opus-5-5" };
    expect(ChatHead.parse(head)).toEqual(head);
  });

  it("gives the tool box full paths and the drawing's up axis", () => {
    const request = { format: 1, tree: "/a/tree.json", parts: "/a/parts.json", up: "y", questions: "/r/questions", proposal: "/r/proposal.json", beat: "/r/beat", answerWithin: 1800 };
    expect(ToolboxRequest.parse(request)).toEqual(request);
    expect(ToolboxRequest.safeParse({ ...request, up: "x" }).success).toBe(false);
  });
});
