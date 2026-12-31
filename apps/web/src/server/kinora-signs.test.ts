import { NO_COST, type RunEnd, type RunEvent } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { looked, signsOf } from "./kinora-signs";

const place = { workspace: "w1", module: "infeed" };
const turn: RunEvent = { type: "turn", message: "Find what moves", find: true };
const end = (how: RunEnd): RunEvent => ({ type: "end", end: how, seconds: 1, ...NO_COST });
const chat = (events: RunEvent[], ended = false) => ({ place, events: [turn, ...events], ended });
const signs = (...runs: Parameters<typeof signsOf>[0]) => signsOf(runs).map(({ sign }) => sign);

describe("the sign of a machine", () => {
  const question: RunEvent = { type: "question", id: "q1", question: "Which way?", options: [] };
  const permission: RunEvent = { type: "permission", id: "p1", words: "Using Bash" };
  const change = (ask: boolean): RunEvent => ({ type: "change", id: "1.c1", why: "Quicker", steps: [], groups: [], shots: [], ask });

  it.each<[string, RunEvent[], string]>([
    ["works", [{ type: "text", text: "Looking" }], "work"],
    ["asks a question", [question], "ask"],
    ["got her answer", [question, { type: "answer", id: "q1", answer: null }], "work"],
    ["asks for one more thing", [question, permission, { type: "answer", id: "q1", answer: "Up" }], "ask"],
    ["may do it", [permission, { type: "permitted", id: "p1", allow: true }], "work"],
    ["waits for Accept", [change(true)], "ask"],
    ["changes it without asking", [change(false)], "work"],
    ["made the change", [change(true), { type: "change-end", id: "1.c1", result: "rejected" }], "work"],
    ["left a question open in the turn before", [question, end("stopped"), turn], "work"],
  ])("while Kinora %s", (_, events, sign) => expect(signs(chat(events))).toEqual([sign]));

  it.each<[RunEnd, string[]]>([
    ["done", ["done"]],
    ["failed", ["bad"]],
    ["plan-limit", ["bad"]],
    ["spending-limit", ["bad"]],
    ["time-limit", ["bad"]],
    ["lock-lost", ["bad"]],
    ["stopped", []],
    ["app-closed", []],
  ])("after a run that ended %s", (how, shown) => expect(signs(chat([end(how)], true))).toEqual(shown));

  it("shows a question of the compare page, and not one you stopped or that has no place yet", () => {
    expect(signs({ place })).toEqual(["work"]);
    expect(signs({ place, reply: { says: "unsure", why: "Not drawn." } })).toEqual(["done"]);
    expect(signs({ place, reply: { says: "nothing", end: "plan-limit" } })).toEqual(["bad"]);
    expect(signs({})).toEqual([]);
  });

  it("goes once you looked, in that machine only, and one that goes on still tells how it ends", () => {
    const [done, other, going] = [chat([end("done")], true), { ...chat([end("failed")], true), place: { ...place, module: "lift" } }, { ...chat([]), place: { ...place, module: "gripper" } }];
    const all = [done, other, going];
    for (const id of ["infeed", "gripper"]) looked(all, { ...place, module: id });
    expect(signsOf(all).map(({ module, sign }) => [module, sign])).toEqual([["lift", "bad"], ["gripper", "work"]]);
    going.ended = true;
    going.events.push(end("done"));
    expect(signsOf(all).map(({ module, sign }) => [module, sign])).toEqual([["lift", "bad"], ["gripper", "done"]]);
  });

  it("says how an earlier run ended only once nothing goes on there", () => expect(signs(chat([end("done")], true), { place })).toEqual(["work"]));
});
