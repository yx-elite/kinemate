import type { MotionFile, MotionStep } from "@kinemate/schema";
import { timing } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { armsOf, sectionsOf } from "./layout";
import { barWords, huesOf, roundsOf, signsOf, standsNow, startsFrom } from "./rows";

const finding = { evidence: "seen", sure: "high" } as const;
const turn = (id: string, name: string, on?: string) => ({ id, name, kind: "turn" as const, parts: [id], axis: [0, 0, 1] as [number, number, number], origin: [0, 0, 0] as [number, number, number], travel: 90, modelledAt: 0, ...(on && { on }), ...finding });
const belt = (id: string, name: string) => ({ id, name, parts: [id], direction: [1, 0, 0] as [number, number, number], surface: 900, ...finding });
const move = (id: string, group: string, why: string, start: MotionStep["start"], to = 90): MotionStep => ({ id, do: "move", group, to, profile: "smooth", start, time: 1, why, by: "kinora" });

/** An arm that goes down, up, over and back for each of `places`, one round after another. */
const cycle = (places: readonly string[]): MotionStep[] =>
  places.flatMap((place, at) => [
    move(`d${at}`, "j2", "Down to pick.", at === 0 ? { first: true } : { after: `b${at - 1}` }),
    move(`u${at}`, "j2", "Lift.", { after: `d${at}` }, 0),
    move(`s${at}`, "j1", `Swing to ${place}.`, { after: `u${at}` }),
    move(`t${at}`, "j3", "Turn the tool.", { with: `s${at}` }),
    move(`b${at}`, "j1", "Return.", { after: `s${at}` }, 0),
    move(`c${at}`, "j3", "Turn back.", { with: `b${at}` }, 0),
  ]);
const robot: MotionFile = {
  format: 1,
  belts: [belt("in", "Infeed"), belt("out", "Outfeed")],
  groups: [turn("j3", "Robot J3 wrist", "j2"), turn("stop", "Stop"), turn("j1", "Robot J1 turret"), turn("j2", "Robot J2 arm", "j1"), turn("rod", "J2 balancer", "j1"), { ...turn("roll", "Drive roller"), drivenBy: { belt: "out", diameter: 60 } }, { id: "box", name: "Box", kind: "carried", parts: ["box"], ...finding }],
  stations: [],
  steps: cycle(["L1 P1", "L1 P2", "L2 P1"]),
};
const { times } = timing(robot.steps);
const sections = sectionsOf(robot, times);

describe("an arm", () => {
  it("keeps its joints together from foot to tool, named by the words they share, those that never move last", () => {
    expect(armsOf(robot).map((arm) => [arm.root, arm.name])).toEqual([["j1", "Robot"]]);
    const arm = sections.find((section) => section.name === "Robot")!;
    expect(arm.rows.map((row) => row.short ?? row.name)).toEqual(["J1 turret", "J2 arm", "J3 wrist", "J2 balancer"]);
    expect(sections.map((section) => section.name)).toEqual(["Belts", "Robot", "Moving groups", "Coupled pulleys", "Carried"]);
  });

  it("is no arm with two groups mounted one on the other", () => {
    expect(armsOf({ ...robot, groups: robot.groups.filter((group) => group.id !== "j3") })).toEqual([]);
  });
});

describe("a row's colour", () => {
  it("is another one for each row that moves, grey for what is carried, and a pulley wears its belt's", () => {
    const hues = huesOf(sections, robot);
    expect(hues.get("in")).toBe("violet");
    expect(hues.get("out")).toBe("teal");
    expect(new Set(["j1", "j2", "j3", "rod"].map((id) => hues.get(id))).size).toBe(4);
    expect(hues.get("box")).toBe("grey");
    expect(hues.get("roll")).toBe(hues.get("out"));
  });

  it("stays when a step's time changes and the rows trade places", () => {
    const steps = robot.steps.map((step) => (step.id === "d0" ? { ...step, time: 9 } : step));
    const after = { ...robot, steps };
    expect(huesOf(sectionsOf(after, timing(steps).times), after)).toEqual(huesOf(sections, robot));
  });
});

describe("rounds", () => {
  const arm = sections.find((section) => section.name === "Robot")!;

  it("are found where the same reasons come back, each named by what only it does", () => {
    const rounds = roundsOf(arm, times);
    expect(rounds.map(({ n, start, end, steps, name }) => [n, start, end, steps.length, name])).toEqual([
      [1, 0, 4, 6, "L1 P1"],
      [2, 4, 8, 6, "L1 P2"],
      [3, 8, 12, 6, "L2 P1"],
    ]);
  });

  it("are none for a section that doesn't repeat itself", () => {
    const steps = cycle(["L1 P1", "L1 P2"]);
    const { times } = timing(steps);
    expect(roundsOf(sectionsOf({ ...robot, steps }, times)[1]!, times)).toEqual([]);
  });
});

describe("a row at the playhead", () => {
  it("has a sign for each step: done, running or still to come", () => {
    expect(signsOf([{ id: "a" }, { id: "b" }, { id: "c" }], { done: new Set(["a"]), running: new Set(["b"]) })).toBe("210");
  });

  it("says where its slide or turn stands, also half way through a step", () => {
    const row = sections[1]!.rows.find((found) => found.id === "j2")!;
    const froms = startsFrom(robot, times);
    expect(row.steps.slice(0, 2).map((step) => froms.get(step.id))).toEqual([0, 90]);
    expect([0, 0.5, 1, 2, 3].map((seconds) => Math.round(standsNow(row.steps, times, froms, 0, seconds)))).toEqual([0, 45, 90, 0, 0]);
    expect(standsNow([], times, froms, 7, 1)).toBe(7);
  });
});

describe("the words on a bar", () => {
  it("are why it moves, then its first words, then where it goes", () => {
    expect(barWords({ why: "Swing to L3 P1." }, "36°")).toEqual(["Swing to L3 P1", "L3 P1", "36°"]);
    expect(barWords({ why: "Down to pick." }, "36°")).toEqual(["Down to pick", "Down", "36°"]);
    expect(barWords({ why: "Lift." }, "36°")).toEqual(["Lift", "36°"]);
  });

  it("are only where it goes for a step of yours, and for a reason too long for a bar", () => {
    expect(barWords({}, "36°")).toEqual(["36°"]);
    expect(barWords({ why: "The pallet waits here until the station after it is free again." }, "36°")).toEqual(["36°"]);
  });

  it.each([
    // Where it goes, at the end.
    ["转到 L3 P1。", "转到 L3 P1", "L3 P1"],
    ["转动到 L2 P6 上方。", "转动到 L2 P6 上方", "L2 P6 上方"],
    ["下降至抓取高度", "下降至抓取高度", "抓取高度"],
    ["把纸箱放到托盘上。", "把纸箱放到托盘上", "托盘上"],
    ["转到工位 2，放下纸箱", "转到工位 2，放下纸箱", "工位 2"],
    // Else the move it starts with.
    ["下降抓取纸箱。", "下降抓取纸箱", "下降"],
    ["伸出推送纸箱", "伸出推送纸箱", "伸出"],
    ["下降到位后夹紧", "下降到位后夹紧", "下降"],
    ["等待托盘送到工位 2", "等待托盘送到工位 2", "等待"],
    ["转动至少 90°", "转动至少 90°", "转动"],
    // Else what stands before the comma, but for when it happens.
    ["夹爪松开，放行纸箱", "夹爪松开，放行纸箱", "夹爪松开"],
    ["托盘通过后，挡停器升起", "托盘通过后，挡停器升起", "挡停器升起"],
    ["托盘送到之前，夹爪保持打开", "托盘送到之前，夹爪保持打开", "托盘送到之前"],
  ])("say %s in short too", (why, whole, brief) => {
    expect(barWords({ why }, "36°")).toEqual([whole, brief, "36°"]);
  });

  it("say a Chinese sentence too long for a bar only in short, as each sign is as wide as two letters", () => {
    expect(barWords({ why: "升降机托起托盘，让挡停器放行下一个托盘" }, "36°")).toEqual(["升降机托起托盘", "36°"]);
    expect(barWords({ why: "等待下一个工位空出，再放行输送带上的托盘" }, "36°")).toEqual(["等待", "36°"]);
    // A place after the comma isn't where this step goes.
    expect(barWords({ why: "夹紧纸箱，防止在转动到 L3 时掉落" }, "36°")).toEqual(["夹紧", "36°"]);
    expect(barWords({ why: "停止输送带，让纸箱不会送到工位 2" }, "36°")).toEqual(["停止输送带", "36°"]);
    expect(barWords({ why: "输送带在夹爪抓取纸箱之前必须完全停止" }, "36°")).toEqual(["36°"]);
  });

  it("are the whole reason or where it goes when a Chinese one has no shorter form", () => {
    expect(barWords({ why: "夹爪夹紧纸箱。" }, "36°")).toEqual(["夹爪夹紧纸箱", "36°"]);
    expect(barWords({ why: "检测到托盘" }, "36°")).toEqual(["检测到托盘", "36°"]);
  });

  it("stay as in English when only a name is Chinese", () => {
    expect(barWords({ why: "Down to 工位 2." }, "36°")).toEqual(["Down to 工位 2", "Down", "36°"]);
  });
});
