import { type Proposal, RunEnd, type RunEvent } from "@kinemate/schema";
import { setLocale } from "@kinemate/words";
import { afterEach, describe, expect, it } from "vitest";
import { chatSoFar, savedProposal, sessionOf, turnsOf } from "./chat-so-far.ts";
import { cutText, screenNow, turnMessage } from "./run-prompt.ts";

const end = (over: Partial<Extract<RunEvent, { type: "end" }>> = {}): RunEvent => ({
  type: "end",
  end: "done",
  seconds: 30,
  usd: 0.2,
  usdExact: true,
  tokens: { in: 1, out: 1, cacheRead: 0, cacheWrite: 0 },
  ...over,
});

const proposal: Proposal = {
  belts: [{ id: "belt1", name: "Infeed belt", parts: ["/a/belt"], evidence: "long and flat", sure: "high", direction: [1, 0, 0], surface: 812.456 }],
  groups: [
    { id: "lift1", name: "Lifter", parts: ["/a/lift", "/a/lift2"], evidence: "on rails", sure: "medium", kind: "slide", axis: [0, 0, 1], travel: 40, modelledAt: 0 },
    { id: "pallet1", name: "Pallet", parts: ["/a/pallet"], evidence: "sits on the belt", sure: "high", kind: "carried", on: "belt1" },
  ],
  stations: [{ name: "Stop 1", at: [100, 0, 812] }],
  cycle: [{ id: "s1", start: { first: true }, time: 2, why: "carry in", do: "run", belt: "belt1" }],
};

const find: RunEvent[] = [
  { type: "turn", message: "two belts", find: true, model: "claude-opus-5-5" },
  ...Array.from({ length: 10 }, (_, at): RunEvent => ({ type: "tool", id: `t${at}`, words: `Looking at part ${at}`, paths: [] })),
  { type: "question", id: "q1", question: "Is the lifter pneumatic?", options: ["Yes", "No"] },
  { type: "answer", id: "q1", answer: "Yes" },
  { type: "question", id: "q2", question: "Does the pallet turn?", options: [] },
  { type: "answer", id: "q2", answer: null },
  { type: "text", text: "Found one belt and a lifter." },
  { type: "proposal", proposal: "p001" },
  end(),
];

describe("turnsOf", () => {
  it("splits a chat at each thing you sent", () => {
    const turns = turnsOf([...find, { type: "turn", message: "which belt is faster?", find: false, model: "claude-opus-5-5" }, { type: "text", text: "Only one." }, end()], { message: "", find: true });
    expect(turns.map(({ message, find, events }) => [message, find, events.length])).toEqual([
      ["two belts", true, find.length - 1],
      ["which belt is faster?", false, 2],
    ]);
  });

  it("gives a chat from before turns one turn, from its head", () => {
    expect(turnsOf([{ type: "text", text: "Hi" }, end()], { message: "the hint", find: true })).toEqual([{ message: "the hint", find: true, events: [{ type: "text", text: "Hi" }, end()] }]);
  });
});

describe("chatSoFar", () => {
  it("keeps what the engineer wrote while Kinora worked, in a turn told whole and in one of one line", () => {
    const said: RunEvent = { type: "said", id: "0a7f3f52-6a5e-4d0e-9f5b-0d6b1c1f1a11", message: "The door is fixed.", find: false };
    const turn: RunEvent[] = [{ type: "turn", message: "two belts", find: true }, { type: "text", text: "On it." }, said, end()];
    const one = chatSoFar(turnsOf(turn, { message: "", find: true }), new Map());
    expect(one).toContain("Engineer: Find what moves. two belts\nEngineer, while you worked: The door is fixed.");
    const many = Array.from({ length: 20 }, (): RunEvent[] => turn).flat();
    expect(chatSoFar(turnsOf(many, { message: "", find: true }), new Map())).toContain("Engineer: Find what moves. two belts Then: The door is fixed.");
  });

  it("tells the next run what was asked, looked at, answered, said and handed in", () => {
    const text = chatSoFar(turnsOf(find, { message: "", find: true }), new Map([["p001", proposal]]));
    expect(text).toContain("Engineer: Find what moves. two belts");
    expect(text).toContain("Looking at part 7; and 2 more.");
    expect(text).not.toContain("Looking at part 8");
    expect(text).toContain("You asked: Is the lifter pneumatic? Engineer: Yes");
    expect(text).toContain("You asked: Does the pallet turn? Engineer: no answer, so you went with your best evidence.");
    expect(text).toContain("You said: Found one belt and a lifter.");
    expect(text).toContain("You handed in proposal p001: belts: Infeed belt (belt1) runs [1, 0, 0], top at 812.456 mm, 1 part.");
    expect(text).toContain("Lifter (lift1) slides along [0, 0, 1], 40 mm, drawn at 0, 2 parts; Pallet (pallet1) carried on belt1, 1 part.");
    expect(text).toContain("stations: Stop 1 at [100, 0, 812]. cycle: s1: Infeed belt (belt1) runs; first; 2 s (a guess).");
    expect(text).not.toContain("ended early");
  });

  it("says when a turn ended early", () => {
    const text = chatSoFar(turnsOf([{ type: "turn", message: "how tall is it?", find: false, model: "m" }, end({ end: "stopped" })], { message: "", find: true }), new Map());
    expect(text).toBe("Engineer: how tall is it?\n(This turn ended early: stopped.)");
  });

  it("keeps the newest three turns whole and gives each older one a line", () => {
    const events = Array.from({ length: 5 }, (_, at): RunEvent[] => [{ type: "turn", message: `question ${at}`, find: false, model: "m" }, { type: "tool", id: `t${at}`, words: `Looking ${at}`, paths: [] }, { type: "text", text: `answer ${at}` }, end()]).flat();
    const text = chatSoFar(turnsOf(events, { message: "", find: true }), new Map());
    expect(text.split("\n\n")[0]).toBe("Engineer: question 0 You said: answer 0");
    expect(text).not.toContain("Looking 1");
    expect(text).toContain("Looking 2");
  });

  it("keeps only the end of long words, and drops the oldest turns past its size", () => {
    const long = "word ".repeat(2000);
    const events = Array.from({ length: 120 }, (_, at): RunEvent[] => [{ type: "turn", message: `question ${at}`, find: false, model: "m" }, { type: "text", text: `${long}end ${at}` }, end()]).flat();
    const text = chatSoFar(turnsOf(events, { message: "", find: true }), new Map());
    expect(text.length).toBeLessThanOrEqual(16_000);
    expect(text).toContain("end 119");
    expect(text).not.toContain("Engineer: question 0 ");
  });
});

describe("turnMessage", () => {
  it("asks to find what moves, with the hint, and puts the chat so far first", () => {
    expect(turnMessage({ message: "", find: true })).toBe("Find what moves in this machine.");
    expect(turnMessage({ message: " two belts ", find: true })).toBe("Find what moves in this machine. The engineer says: two belts");
    expect(turnMessage({ message: "which belt is faster?", find: false, earlier: "Engineer: Find what moves." })).toBe("The chat so far:\n\nEngineer: Find what moves.\n\nNow: The engineer says: which belt is faster?");
  });

  it("puts the module's newest saved proposal first, for a chat that doesn't hold it", () => {
    const saved = savedProposal("p003", proposal);
    expect(saved).toMatch(/^What moves in this machine, from the module's newest saved proposal p003: belts: Infeed belt \(belt1\)/);
    // Its cycle is in the timeline, which says what plays now.
    expect(saved).not.toContain("cycle");
    expect(turnMessage({ message: "how far does the lifter go?", find: false, saved })).toBe(`${saved}\n\nNow: The engineer says: how far does the lifter go?`);
    expect(turnMessage({ message: "and the belt?", find: false, saved, earlier: "Engineer: how far?" })).toBe(`${saved}\n\nThe chat so far:\n\nEngineer: how far?\n\nNow: The engineer says: and the belt?`);
  });
});

describe("a turn that was cut off", () => {
  it("is told by who ended it, and one that was done isn't", () => {
    expect(cutText("done", true)).toBeUndefined();
    expect(cutText("stopped", true)).toMatch(/^The engineer stopped your last turn before it was done\. What you had not handed in by then is gone/);
    for (const end of [undefined, ...RunEnd.exclude(["done", "stopped"]).options]) expect(cutText(end, true)).toMatch(/^Your last turn was cut off before it was done, such as by an error, a limit or a restart\. What you had not handed in by then is gone/);
  });

  it("stands before the timeline, and points at it only when there is one", () => {
    const message = (timeline?: string) => turnMessage({ message: "slower", find: false, mark: "0a1b2c3d4e5f", cut: cutText("stopped", timeline !== undefined), timeline });
    expect(message("The timeline now: …")).toMatch(/^This turn's code: \[0a1b2c3d4e5f\]\n\nThe engineer stopped .+The timeline now, below, is the true state.+\n\nThe timeline now: …\n\nNow: The engineer says: slower$/);
    expect(message()).toMatch(/Nothing is on the timeline yet, and what the engineer writes now counts more .+\n\nNow: The engineer says: slower$/);
  });
});

describe("the language of the engineer's screen", () => {
  afterEach(() => setLocale("en"));

  it("is told only when it isn't English, with the names on the screen", () => {
    setLocale("en-GB");
    expect(screenNow()).toBeUndefined();
    setLocale("en-XA");
    expect(screenNow()).toMatch(/^The engineer's screen is in .+ \(en-XA\)\. When you write in that language, call things as it does: Model is "\[Mödél .+\]", .+\.$/);
  });

  it("comes before all else", () => {
    expect(turnMessage({ message: "", find: true, screen: "The screen.", timeline: "The timeline now." })).toBe("The screen.\n\nThe timeline now.\n\nNow: Find what moves in this machine.");
  });
});

describe("sessionOf", () => {
  it("gives the newest session and the total it last counted", () => {
    const total = { usd: 0.2, models: {} };
    expect(sessionOf(find)).toBeUndefined();
    expect(sessionOf([{ type: "session", id: "s1" }, { type: "session", id: "s1", total }, { type: "turn", message: "x", find: false, model: "m" }, { type: "session", id: "s1" }])).toEqual({ id: "s1", total });
    // A new session counts from nothing.
    expect(sessionOf([{ type: "session", id: "s1", total }, { type: "session", id: "s2" }])).toEqual({ id: "s2" });
  });
});

describe("turnMessage with the timeline", () => {
  it("puts the timeline now first, before the saved proposal and the chat so far", () => {
    expect(turnMessage({ message: "faster?", find: false, timeline: "The timeline now: …", saved: "What moves: …", earlier: "Engineer: hi" })).toBe(
      "The timeline now: …\n\nWhat moves: …\n\nThe chat so far:\n\nEngineer: hi\n\nNow: The engineer says: faster?",
    );
  });
});
