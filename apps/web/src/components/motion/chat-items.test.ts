import { messageOf, type RunEvent } from "@kinemate/schema";
import { describe, expect, it, test } from "vitest";
import { allAsked, askedText, changesMade, changeWaiting, chatOf, newestLook, newestTurn } from "./chat-items";

const cost = { tokens: { in: 10, out: 200, cacheRead: 2000, cacheWrite: 500 }, usd: 0.31, usdExact: true };

describe("chatOf", () => {
  test("joins a tool use and its end into one row, with how long it took", () => {
    const { items } = chatOf([
      { type: "text", text: "  I'll look at the whole machine first. ", at: 0.5 },
      { type: "tool", id: "t1", words: "Looking inside Stopper", paths: ["Line/Stopper:1"], at: 1 },
      { type: "tool-end", id: "t1", failed: false, at: 1.6 },
      { type: "tool", id: "t2", words: "Looking at Rod", paths: ["Line/Rod:1"], at: 2 },
      { type: "tool-end", id: "t2", failed: true, at: 2.1 },
    ]);
    expect(items).toMatchObject([
      { kind: "text", text: "I'll look at the whole machine first." },
      { kind: "tool", words: "Looking inside Stopper", state: "done", seconds: 0.6 },
      { kind: "tool", words: "Looking at Rod", state: "failed" },
    ]);
  });

  test("a use Kinemate's check sent back is no failure, and a page that can't be read is one", () => {
    const { items } = chatOf([
      { type: "tool", id: "t1", words: "Submitting the detected motion", paths: [] },
      { type: "tool-end", id: "t1", failed: true, why: 'Error executing tool submit_proposal: Not handed in. Fix these:\n- Group "lift" has no parts.' },
      { type: "tool", id: "t2", words: "Reading example.com", paths: [] },
      { type: "tool-end", id: "t2", failed: true, why: "The page can't be read." },
    ]);
    expect(items).toMatchObject([
      { state: "sent-back", why: 'Not handed in. Fix these:\n- Group "lift" has no parts.' },
      { state: "failed", why: "The page can't be read." },
    ]);
  });

  test("a question waits until its answer comes, and null means use your best guess", () => {
    const asked: RunEvent[] = [{ type: "question", id: "q1", question: "Which way do the belts run?", options: ["Left to right", "Right to left"] }];
    const waiting = chatOf(asked);
    expect(allAsked(waiting).at(-1)).toMatchObject({ kind: "question", id: "q1" });
    const answered = chatOf([...asked, { type: "answer", id: "q1", answer: null }]);
    expect(allAsked(answered).at(-1)).toBeUndefined();
    expect(answered.items[0]).toMatchObject({ answer: null });
  });

  test("a permission waits until it is allowed or denied", () => {
    const asked: RunEvent[] = [{ type: "permission", id: "p1", words: "Use the terminal" }];
    expect(allAsked(chatOf(asked)).at(-1)).toMatchObject({ kind: "permission" });
    expect(chatOf([...asked, { type: "permitted", id: "p1", allow: false }]).items[0]).toMatchObject({ allow: false });
  });

  test("after the end nothing waits or runs, and the cost is the end's", () => {
    const chat = chatOf([
      { type: "question", id: "q1", question: "Which way?", options: [] },
      { type: "tool", id: "t1", words: "Looking at the whole machine", paths: [] },
      { type: "cost", ...cost, usd: 0.1, usdExact: false },
      { type: "end", end: "stopped", seconds: 12, ...cost },
    ]);
    expect(allAsked(chat).at(-1)).toBeUndefined();
    expect(chat.items[1]).toMatchObject({ state: "failed" });
    expect(chat.cost).toEqual(cost);
    expect(chat.end).toMatchObject({ end: "stopped" });
  });

  test("each thing you sent starts a turn, with its own cost and end", () => {
    const chat = chatOf([
      { type: "turn", message: "", find: true, model: "m", at: 0 },
      { type: "question", id: "q1", question: "Which way?", options: [] },
      { type: "tool", id: "t1", words: "Looking at the whole machine", paths: [] },
      { type: "end", end: "stopped", seconds: 12, ...cost },
      { type: "turn", message: "which belt is faster?", find: false, model: "m", at: 40 },
      { type: "tool", id: "t2", words: "Looking at Belt", paths: [] },
    ]);
    expect(chat.items.map((item) => item.kind)).toEqual(["you", "question", "tool", "you", "tool"]);
    expect(chat.items[3]).toMatchObject({ message: "which belt is faster?", find: false });
    expect(chat).toMatchObject({ turns: 2, turnAt: 40, end: undefined, cost: undefined });
    // The first turn's tool ended with it; its unanswered question doesn't hold up the second.
    expect(chat.items[2]).toMatchObject({ state: "failed" });
    expect(chat.items[4]).toMatchObject({ state: "running" });
    expect(allAsked(chat).at(-1)).toBeUndefined();
  });

  test("lists every request the newest turn waits on, oldest first", () => {
    const chat = chatOf([
      { type: "question", id: "q1", question: "Which way?", options: [] },
      { type: "permission", id: "p1", words: "Using Bash" },
      { type: "question", id: "q2", question: "How far?", options: [] },
      { type: "answer", id: "q1", answer: "Left" },
    ]);
    expect(allAsked(chat).map((item) => item.id)).toEqual(["p1", "q2"]);
    expect(allAsked(chat).at(-1)).toMatchObject({ id: "q2" });
  });

  test("shows what a chat from before turns asked, from its first line", () => {
    const chat = chatOf([{ type: "text", text: "Looking." }], { message: "two belts", find: true });
    expect(chat.items[0]).toMatchObject({ kind: "you", message: "two belts", find: true });
    expect(chat.turns).toBe(1);
    expect(chatOf([{ type: "turn", message: "hi", find: false, model: "m" }], { message: "hi", find: false }).items).toHaveLength(1);
  });

  test("leaves out empty words and the end of a tool use it never saw start", () => {
    expect(chatOf([{ type: "text", text: "  " }, { type: "tool-end", id: "t9", failed: false }]).items).toEqual([]);
  });
});

test("/find at the start asks to find what moves, with the rest as a hint", () => {
  expect(messageOf("/find two belts ")).toEqual({ message: "two belts", find: true });
  expect(messageOf("/find")).toEqual({ message: "", find: true });
  expect(messageOf("/finder")).toEqual({ message: "/finder", find: false });
  expect(messageOf(" which belt is faster? ")).toEqual({ message: "which belt is faster?", find: false });
  expect([askedText("", true), askedText("two belts", true), askedText("hi", false)]).toEqual(["Detect motion", "Detect motion: two belts", "hi"]);
});

test("newestLook finds the newest tool use that looks at parts or at a space", () => {
  const { items } = chatOf([
    { type: "tool", id: "t1", words: "Looking at Rod", paths: ["Line/Rod:1"] },
    { type: "tool", id: "t2", words: "Looking at the parts in one place", paths: [], box: [[0, 0, 0], [1, 1, 1]] },
    { type: "tool", id: "t3", words: 'Searching for "stopper"', paths: [] },
  ]);
  expect(newestLook(items)).toMatchObject({ id: "t2" });
});

test("a change of Kinora's waits for you while it asks, takes the steps as they went in, and Undo marks it undone", () => {
  const step = { id: "s1", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.6, by: "kinora", profile: "air" } as const;
  const asked: RunEvent[] = [
    { type: "turn", message: "faster", find: false, model: "m", steps: [{ id: "s1", words: "Stopper: Extends 0 → 25 mm" }] },
    { type: "change", id: "1.c1", why: "Faster.", steps: [{ id: "s1", before: step, after: { ...step, time: 0.4 } }], ask: true },
  ];
  const waiting = chatOf(asked);
  expect(waiting.items[0]).toMatchObject({ kind: "you", steps: [{ id: "s1" }] });
  expect(changeWaiting(waiting)).toMatchObject({ id: "1.c1" });
  // The card above the shut chat asks it too.
  expect(allAsked(waiting).map((item) => item.kind)).toEqual(["change"]);
  const made = chatOf([...asked, { type: "change-end", id: "1.c1", result: "applied", steps: [{ id: "s1", before: step, after: { ...step, time: 0.45 } }] }]);
  expect(changeWaiting(made)).toBeUndefined();
  expect(allAsked(made)).toEqual([]);
  expect(changesMade(made.items)).toMatchObject([{ id: "1.c1", steps: [{ after: { time: 0.45 } }] }]);
  const undone = chatOf([...asked, { type: "change-end", id: "1.c1", result: "applied" }, { type: "undone", ids: ["1.c1"] }]);
  expect(changesMade(undone.items)).toEqual([]);
  expect(undone.items[1]).toMatchObject({ undone: true });
});

test("a change that its run ended on asks no more, also one that comes after the end, and one that still went in says so", () => {
  const change = (id: string): RunEvent => ({ type: "change", id, why: "Closer.", steps: [], shots: [], ask: true });
  const end: RunEvent = { type: "end", end: "failed", message: "Stopped.", seconds: 9, tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false };
  const left = [{ type: "turn", message: "closer", find: false } as RunEvent, change("1.c1"), end, change("1.c2")];
  const over = { result: "failed", failed: "the run ended first." };
  expect(chatOf(left).items.slice(1)).toMatchObject([over, over]);
  // The next turn's own change waits again.
  const next = chatOf([...left, { type: "turn", message: "again", find: false } as RunEvent, change("2.c1")]);
  expect(changeWaiting(next)).toMatchObject({ id: "2.c1" });
  expect(next.items.at(-1)).not.toHaveProperty("result");
  const late = chatOf([...left, { type: "change-end", id: "1.c1", result: "applied" }]);
  expect(changesMade(late.items)).toMatchObject([{ id: "1.c1" }]);
});

test("keeps the cycle and the shots a message is about, and those a change of Kinora's touched", () => {
  const shot = { id: "lift", title: "Lift", from: [1, 0, 0] as [1, 0, 0], move: "hold" as const, seconds: 5 };
  const chat = chatOf([
    { type: "turn", message: "shorter", find: false, cycle: "c2", model: "m", shots: [{ shot: "lift", words: "Shot 2: Lift" }] },
    { type: "change", id: "1.c1", why: "Shorter.", steps: [], shots: [{ id: "lift", before: shot, after: { ...shot, seconds: 3 } }], ask: true },
  ]);
  expect(chat.items[0]).toMatchObject({ kind: "you", cycle: "c2", shots: [{ shot: "lift" }] });
  expect(changeWaiting(chat)).toMatchObject({ id: "1.c1", steps: [], shots: [{ id: "lift", after: { seconds: 3 } }] });
});

describe("a rewind in the chat", () => {
  const point = { revision: "rev01", look: "a".repeat(64), placement: "b".repeat(64) };
  const turn = (message: string, at: number, more = {}): RunEvent => ({ type: "turn", message, find: false, model: "m", at, point, ...more });
  const end: RunEvent = { type: "end", end: "done", seconds: 1, tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false };
  const rewound = (id: string, turn: number, sentAt: number, keepsChat = false): RunEvent => ({ type: "rewound", id, turn, sentAt, keepsChat, before: point, to: point });
  const talk = [turn("one", 0), end, turn("two", 60), end];

  it("is a line in place of the messages it took away, which its Undo brings back", () => {
    const chat = chatOf([...talk, rewound("r1", 1, 60)]);
    expect(chat.items).toMatchObject([{ kind: "you", message: "one", rewinds: true }, { kind: "rewound", to: 60, keepsChat: false, newest: true }]);
    expect(chat).toMatchObject({ turns: 1, rewound: true });
    expect(chatOf([...talk, rewound("r1", 1, 60), { type: "rewind-undone", id: "r1" }]).items).toMatchObject([{ message: "one" }, { message: "two" }]);
  });

  it("leaves nothing going on after one to the first message, and only the newest can be undone", () => {
    expect(chatOf([turn("one", 0), rewound("r1", 0, 0)])).toMatchObject({ turns: 0, rewound: true, items: [{ kind: "rewound" }] });
    const lines = chatOf([...talk, rewound("r1", 1, 60, true), rewound("r2", 0, 0, true)]).items.filter((item) => item.kind === "rewound");
    expect(lines).toMatchObject([{ id: "r1", newest: false }, { id: "r2", newest: true }]);
  });

  it("knows a message with no machine kept from a recorded run's, which has no way back", () => {
    const { items } = chatOf([turn("old", 0, { point: undefined }), end, turn("recorded", 9, { point: undefined, recorded: { model: "m", seconds: 1, events: 1 } })]);
    expect(items).toMatchObject([{ rewinds: false }, { message: "recorded" }]);
    expect(items[1]).not.toHaveProperty("rewinds");
  });
});

describe("a message Kinora read while it worked", () => {
  const turn = (message: string, more = {}): RunEvent => ({ type: "turn", message, find: false, model: "m", at: 0, ...more });
  const said: RunEvent = { type: "said", id: "m1", message: "Slower.", find: false, at: 3 };

  it("stands in the chat where it was read, in the turn that goes on, and can't be rewound to by itself", () => {
    const chat = chatOf([turn("one"), { type: "text", text: "First.", at: 1 }, said, { type: "text", text: "Then.", at: 4 }]);
    expect(chat.items).toMatchObject([{ kind: "you", message: "one", turn: 0 }, { kind: "text" }, { kind: "you", id: "m1", message: "Slower.", inTurn: true, turn: 0 }, { kind: "text", text: "Then." }]);
    expect(chat.items[2]).not.toHaveProperty("rewinds");
    expect(chat.turns).toBe(1);
  });

  it("doesn't start the newest turn: a question from before it still waits", () => {
    const chat = chatOf([turn("one"), { type: "question", id: "q1", question: "Which way?", options: ["Left", "Right"] }, said]);
    expect(newestTurn(chat.items)).toMatchObject([{ kind: "question" }, { kind: "you", id: "m1" }]);
    expect(allAsked(chat)).toMatchObject([{ id: "q1" }]);
  });

  it("knows a turn that started with a waiting message by the id it had in the line", () => {
    expect(chatOf([turn("one", { waited: "m1" })]).items).toMatchObject([{ kind: "you", id: "m1" }]);
  });
});
