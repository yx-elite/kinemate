import type { RunEvent } from "@kinemate/schema";
import { describe, expect, test } from "vitest";
import { chatOf, newestLook, waitingOn } from "./chat-items";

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

  test("a question waits until its answer comes, and null means use your best guess", () => {
    const asked: RunEvent[] = [{ type: "question", id: "q1", question: "Which way do the belts run?", options: ["Left to right", "Right to left"] }];
    const waiting = chatOf(asked);
    expect(waitingOn(waiting)).toMatchObject({ kind: "question", id: "q1" });
    const answered = chatOf([...asked, { type: "answer", id: "q1", answer: null }]);
    expect(waitingOn(answered)).toBeUndefined();
    expect(answered.items[0]).toMatchObject({ answer: null });
  });

  test("a permission waits until it is allowed or denied", () => {
    const asked: RunEvent[] = [{ type: "permission", id: "p1", words: "Use the terminal" }];
    expect(waitingOn(chatOf(asked))).toMatchObject({ kind: "permission" });
    expect(chatOf([...asked, { type: "permitted", id: "p1", allow: false }]).items[0]).toMatchObject({ allow: false });
  });

  test("after the end nothing waits or runs, and the cost is the end's", () => {
    const chat = chatOf([
      { type: "question", id: "q1", question: "Which way?", options: [] },
      { type: "tool", id: "t1", words: "Looking at the whole machine", paths: [] },
      { type: "cost", ...cost, usd: 0.1, usdExact: false },
      { type: "end", end: "stopped", seconds: 12, ...cost },
    ]);
    expect(waitingOn(chat)).toBeUndefined();
    expect(chat.items[1]).toMatchObject({ state: "failed" });
    expect(chat.cost).toEqual(cost);
    expect(chat.end).toMatchObject({ end: "stopped" });
  });

  test("leaves out empty words and the end of a tool use it never saw start", () => {
    expect(chatOf([{ type: "text", text: "  " }, { type: "tool-end", id: "t9", failed: false }]).items).toEqual([]);
  });
});

test("newestLook finds the newest tool use that looks at parts or at a space", () => {
  const { items } = chatOf([
    { type: "tool", id: "t1", words: "Looking at Rod", paths: ["Line/Rod:1"] },
    { type: "tool", id: "t2", words: "Looking at the parts in one place", paths: [], box: [[0, 0, 0], [1, 1, 1]] },
    { type: "tool", id: "t3", words: 'Searching for "stopper"', paths: [] },
  ]);
  expect(newestLook(items)).toMatchObject({ id: "t2" });
});
