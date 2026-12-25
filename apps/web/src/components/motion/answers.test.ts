import type { RunEvent } from "@kinemate/schema";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { setOf } from "./answers";
import { allAsked, chatOf } from "./chat-items";
import { ChatSteps } from "./chat-steps";

const turn = (message: string): RunEvent => ({ type: "turn", message, find: false });
const stopped: RunEvent = { type: "end", end: "stopped", seconds: 9, tokens: { in: 1, out: 1, cacheRead: 0, cacheWrite: 0 }, usd: 0.1, usdExact: true };
/** A question as the tool box asks it: it counts from q1 again in every turn. */
const asks = (id: string, question: string, more: Partial<Extract<RunEvent, { type: "question" }>> = {}): RunEvent => ({ type: "question", id, question, options: [], ...more });

const none = async () => undefined;
/** The words and buttons of the chat's rows, one after another, as its builder sees them while Kinora works. */
const drawn = (events: RunEvent[]) =>
  renderToStaticMarkup(createElement(ChatSteps, { items: chatOf(events).items, live: true, onAnswer: none, onPermit: none, focus: null, onTool: () => {}, proposals: [], shown: null, onShow: () => {} }))
    .split(/<[^>]*>/)
    .filter(Boolean);

describe("a question you never answered", () => {
  const old = [turn("Check the stopper"), asks("q1", "How far does the stopper go?", { options: ["25 mm", "40 mm"] })];
  const next = [turn("Now look at the lift"), asks("q1", "How far does the lift go?", { options: ["100 mm", "120 mm"] })];

  it.each([
    ["after Stop", [...old, stopped, ...next]],
    // Kinemate closed in the middle of the turn, so its chat holds no end.
    ["in a chat that doesn't say how the turn ended", [...old, ...next]],
  ])("can't be answered in the next turn, %s", (_, events) => {
    expect(drawn(events)).toEqual(["Check the stopper", "How far does the stopper go?", "No answer: the run ended first.", "Now look at the lift", "How far does the lift go?", "100 mm", "120 mm", "Skip, use your best guess"]);
    expect(allAsked(chatOf(events))).toMatchObject([{ question: "How far does the lift go?" }]);
  });

  it("doesn't say you denied what you never answered", () => {
    const words = drawn([turn("Look it up"), { type: "permission", id: "p1", words: "Using Bash" }, asks("q1", "May it change this step?", { options: ["Allow", "Deny"] }), stopped, turn("Go on")]);
    expect(words).toEqual(["Look it up", "Kinora asks first: ", "Using Bash", "No answer: the run ended first.", "May it change this step?", "No answer: the run ended first.", "Go on"]);
  });

  it("doesn't mix into the questions Kinora asks together in the next turn", () => {
    const together = (words: string) => [0, 1].map((place) => asks(`q${place + 1}`, `${words} ${place + 1}`, { set: { id: "q1", place, of: 2 } }));
    const { items } = chatOf([turn("Check the stopper"), ...together("Old"), stopped, turn("Now look at the lift"), ...together("New")]);
    const newest = items.at(-1);
    expect(newest?.kind === "question" && setOf(newest, items).map(({ question }) => question)).toEqual(["New 1", "New 2"]);
  });
});

it("counts the questions of a set that are still on their way, so you can't send the first one alone", () => {
  const first = asks("q1", "How fast do the belts run?", { options: ["200 mm/s"], set: { id: "q1", place: 0, of: 2 } });
  expect(drawn([turn("Find what moves"), first])).toEqual(["Find what moves", "How fast do the belts run?", "200 mm/s", "Back", "1 of 2", "Skip", "Next"]);
});
