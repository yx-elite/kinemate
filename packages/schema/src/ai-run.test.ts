import { readFileSync } from "node:fs";
import { inEnglish } from "@kinemate/words";
import { describe, expect, it } from "vitest";
import { ChatHead, Proposal, proposalProblems, RunEvent, RunModel, ToolboxRequest, UsageLine } from "./ai-run.ts";

/** The changes the tool box's tests check too, so both give the same problems. */
const shared = JSON.parse(readFileSync(new URL("../test/proposal-problems.json", import.meta.url), "utf-8"));

const conveyor = shared.proposal;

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

  it("names, in plain words, what doesn't fit together, as the tool box does", () => {
    for (const { set, to, problems } of shared.changes) {
      const proposal = structuredClone(shared.proposal);
      const at = set.slice(0, -1).reduce((inside: Record<string | number, unknown>, key: string | number) => inside[key] as Record<string | number, unknown>, proposal);
      at[set.at(-1)] = to;
      expect(proposalProblems(proposal).map(inEnglish)).toEqual(problems);
    }
  });

  it("lets a table that spins turn past its travel, and a belt with a speed drive a pulley", () => {
    const spinning = changed((p) => {
      Object.assign(p.groups[1], { spins: true, startsAt: 450 });
      p.cycle[2].to = 450;
    });
    expect(proposalProblems(Proposal.parse(spinning))).toEqual([]);
    const driven = changed((p) => {
      p.belts[0].speed = 200;
      p.groups[1].drivenBy = { belt: "top", diameter: 50 };
      p.cycle.splice(2, 1);
    });
    expect(proposalProblems(Proposal.parse(driven))).toEqual([]);
  });

  it("gives the same problems through parsing, so a bad proposal never parses", () => {
    expect(Proposal.safeParse(changed((p) => (p.groups[3].id = "s1"))).error?.issues.map((issue) => issue.message)).toEqual(['The name "s1" is used twice.']);
  });

  it("checks a 700-step chained cycle and detects late loops and overlaps cleanly", () => {
    const steps = Array.from({ length: 700 }, (_, i) => ({
      id: `step-${i}`,
      do: "move" as const,
      group: i % 2 === 0 ? "stop1" : "arm",
      to: i % 2 === 0 ? (i % 4 === 0 ? 20 : 0) : 90,
      start: i === 0 ? { first: true as const } : { after: `step-${i - 1}` },
      time: 0.5,
      why: `Step ${i}`,
    }));
    const large = changed((p) => (p.cycle = steps));
    expect(proposalProblems(large)).toEqual([]);
    const withLoop = changed((p) => {
      p.cycle = steps.map((step, i) => (i === 698 ? { ...step, start: { after: "step-699" } } : step));
    });
    expect(proposalProblems(withLoop).map(inEnglish)).toEqual(["Steps wait for each other in a loop: step-698 → step-699 → step-698."]);
    const withOverlap = changed((p) => {
      p.cycle = steps.map((step, i) => (i === 699 ? { ...step, start: { with: "step-697" } } : step));
    });
    expect(proposalProblems(withOverlap).map(inEnglish)).toEqual(['Steps "step-697" and "step-699" both move "arm" at the same time. Start one after the other ends.']);
  });
});

describe("RunEvent", () => {
  it("takes each kind of event the page shows", () => {
    const cost = { tokens: { in: 20, out: 6313, cacheRead: 120172, cacheWrite: 22668 }, usd: 0.33, usdExact: true };
    for (const event of [
      { type: "text", text: "Looking at the stoppers" },
      { type: "tool", id: "t1", tool: "list_children", words: "Looking inside Stopper Unit", paths: ["Conveyor/Stopper Unit (SUB):1"], box: [[0, 0, 0], [10, 10, 10]] },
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
    const head = { format: 1, startedAt: "2026-12-20T10:14:00Z", ...where, revision: "rev01", hint: "", find: false, adapter: "api-key", model: "claude-opus-5-5" };
    expect(ChatHead.parse(head)).toEqual(head);
    // Chats from before turns all asked to find what moves.
    const { find: _, ...old } = head;
    expect(ChatHead.parse(old).find).toBe(true);
  });

  it("gives the tool box full paths and the drawing's up axis", () => {
    const request = { format: 1, tree: "/a/tree.json", parts: "/a/parts.json", up: "y", questions: "/r/questions", proposal: "/r/proposal.json", beat: "/r/beat", answerWithin: 1800 };
    expect(ToolboxRequest.parse(request)).toEqual(request);
    expect(ToolboxRequest.safeParse({ ...request, up: "x" }).success).toBe(false);
  });
});

describe("RunModel", () => {
  it("takes a model id, also one that names its service first, as OpenCode's do", () => {
    for (const id of ["claude-opus-5-5", "gemini-3-pro", "claude-opus-4-6[1m]", "opencode/big-pickle", "openrouter/anthropic/claude-opus"]) expect(RunModel.safeParse(id).success, id).toBe(true);
  });

  it("refuses spaces, `..`, a `/` at either end or twice, and long ids", () => {
    for (const id of ["", "two words", "/opencode/big-pickle", "opencode/", "opencode//big-pickle", "../secret", "opencode/../x", "a".repeat(121)]) expect(RunModel.safeParse(id).success, id).toBe(false);
  });
});
