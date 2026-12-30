import type { MotionStep } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { changeLines } from "./change-words";

const motion = {
  belts: [],
  groups: [{ id: "stop1", name: "Stopper", kind: "slide" as const, parts: ["/m/rod"], axis: [0, 0, 1] as [number, number, number], travel: 25, modelledAt: 0, why: "x", sure: "high" as const }],
  steps: [] as MotionStep[],
};
const step: MotionStep = { id: "s1", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.6, by: "kinora", profile: "air" };

describe("changeLines", () => {
  it("says what changed on each step, from before to after", () => {
    const lines = changeLines(motion as never, [
      { id: "s1", before: step, after: { ...step, time: 0.4 } },
      { id: "s1", before: { ...step, time: 0.2 }, after: { ...step, time: 0.15 } },
      { id: "s2", before: null, after: { ...step, id: "s2", to: 0, start: { after: "s1" }, time: 0.3 } },
      { id: "s3", before: { ...step, id: "s3" }, after: null },
      { id: "s1", before: step, after: { ...step, to: 20, profile: "smooth", seeThrough: { parts: ["/m/guard"], why: "It hides the rod.", accepted: false } } },
    ]);
    expect(lines).toEqual([
      "Stopper: step removed (Stopper to 25 mm)",
      "Stopper: time 0.6 → 0.4 s",
      "Stopper: time 0.2 → 0.15 s",
      "Stopper: to 25 → 20 mm, air → smooth profile, 1 part transparent during the step",
      "Stopper: new step, Stopper to 0 mm, 0.3 s, after Stopper",
    ]);
  });

  it("names the first steps of a big change and counts the rest, so its buttons stay in sight", () => {
    const added = (count: number) => Array.from({ length: count }, (_, at) => ({ id: `n${at}`, before: null, after: { ...step, id: `n${at}` } }));
    expect(changeLines(motion as never, added(11))).toHaveLength(11);
    const lines = changeLines(motion as never, added(200), [{ id: "stop1", before: {}, after: { startsAt: 5 } }]);
    expect(lines).toHaveLength(12);
    expect(lines.slice(-2)).toEqual(["and 190 more steps", "Stopper: starts at 0 → 5 mm"]);
    // The tool box names a step that goes last, and one that changes among the new ones.
    const [gone, slower, ...rest] = changeLines(motion as never, [...added(30), { id: "s1", before: step, after: { ...step, time: 0.4 } }, { id: "s2", before: step, after: null }]);
    expect([gone, slower]).toEqual(["Stopper: step removed (Stopper to 25 mm)", "Stopper: time 0.6 → 0.4 s"]);
    expect(rest.at(-1)).toBe("and 22 more steps");
  });

  it("says what a group or belt is mounted on now and how a group carries", () => {
    const line = {
      belts: [{ id: "short", name: "Lift belt" }],
      groups: [
        { id: "popup", name: "Pop-up", kind: "slide" as const },
        { id: "lift", name: "Lift", kind: "slide" as const },
        { id: "gripper", name: "Gripper", kind: "slide" as const },
        { id: "pusher", name: "Pusher", kind: "slide" as const },
        { id: "part", name: "Part", kind: "carried" as const },
        { id: "pallet-1", name: "Pallet 1", kind: "carried" as const },
      ],
      steps: [] as MotionStep[],
    };
    const lines = changeLines(line as never, [], [
      { id: "popup", before: { carries: { from: 10 } }, after: { carries: { from: 12 } } },
      { id: "gripper", before: {}, after: { on: "lift" } },
      { id: "pusher", before: {}, after: { carries: { from: 20, way: "pushes" } } },
      { id: "popup", before: { carries: { from: 10 } }, after: {} },
      { id: "pusher", before: { carries: { from: 20, way: "pushes" } }, after: { carries: { from: 20 } } },
      { id: "gripper", before: { on: "lift" }, after: {} },
      { id: "part", before: {}, after: { on: "pallet-1" } },
      { id: "short", before: {}, after: { on: "lift" } },
    ]);
    expect(lines).toEqual([
      "Pop-up: carries from 10 → 12 mm",
      "Gripper: now mounted on Lift",
      "Pusher: pushes from 20 mm",
      "Pop-up: no longer carries anything",
      "Pusher: lifts from 20 mm",
      "Gripper: no longer mounted",
      "Part: starts on Pallet 1",
      "Lift belt: now mounted on Lift",
    ]);
  });

  it("says who a carried thing passes to, where a belt runs to, and where a thing shows up", () => {
    const line = {
      belts: [{ id: "top", name: "Top belt" }],
      groups: [...motion.groups, { id: "pallet-1", name: "Pallet 1", kind: "carried" as const }, { id: "part", name: "Part", kind: "carried" as const }],
      steps: [] as MotionStep[],
    };
    const pass: MotionStep = { id: "p1", do: "pass", thing: "pallet-1", to: "stop1", start: { first: true }, time: 0.5, by: "kinora" };
    const run: MotionStep = { id: "r1", do: "run", belt: "top", start: { first: true }, time: 1, by: "kinora" };
    const lines = changeLines(line as never, [
      { id: "p1", before: null, after: pass },
      { id: "p1", before: pass, after: { ...pass, to: "away" } },
      { id: "p1", before: { ...pass, to: "away" }, after: { ...pass, to: "top", at: "Station 1" } },
      { id: "r1", before: run, after: { ...run, to: "Station 2" } },
      { id: "p2", before: null, after: { ...pass, id: "p2", thing: "part", to: "pallet-1" } },
      { id: "p2", before: { ...pass, id: "p2", thing: "part", to: "pallet-1" }, after: { ...pass, id: "p2", thing: "part", to: "stop1" } },
    ]);
    expect(lines).toEqual([
      "Pallet 1: passes to Stopper → away",
      "Pallet 1: passes to away → Top belt, appears at Station 1",
      "Top belt: runs to Station 2",
      "Part: passes to Pallet 1 → Stopper",
      "Pallet 1: new step, Pallet 1 passes to Stopper, 0.5 s, first",
      "Part: new step, Part goes onto Pallet 1, 0.5 s, first",
    ]);
  });

  it("says a belt's new speed, where a group starts, that a table spins, what turns a pulley, and copies added or taken away", () => {
    const line = {
      belts: [{ id: "top", name: "Top belt" }],
      groups: [...motion.groups, { id: "table", name: "Table", kind: "turn" as const }, { id: "pulley", name: "Pulley", kind: "turn" as const }, { id: "pallet-1", name: "Pallet 1", kind: "carried" as const }],
      steps: [] as MotionStep[],
    };
    const lines = changeLines(line as never, [], [
      { id: "top", before: {}, after: { speed: 200 } },
      { id: "stop1", before: {}, after: { startsAt: 25 } },
      { id: "table", before: {}, after: { spins: true } },
      { id: "pulley", before: {}, after: { drivenBy: { belt: "top", diameter: 50 } } },
      { id: "pallet-1", before: {}, after: { copies: [{ id: "pallet-2", at: "Station 1" }, { id: "pallet-3", at: "Station 2" }] } },
      { id: "pallet-1", before: { copies: [{ id: "pallet-2", at: "Station 1" }] }, after: {} },
    ]);
    expect(lines).toEqual([
      "Top belt: runs at 200 mm/s",
      "Stopper: starts at 0 → 25 mm",
      "Table: rotates continuously now",
      "Pulley: turns with Top belt (pulley 50 mm)",
      "Pallet 1: adds pallet-2 at Station 1, pallet-3 at Station 2",
      "Pallet 1: removes pallet-2",
    ]);
  });

  it("says what a group is pinned to, and the point when only the point changes", () => {
    const line = { belts: [], groups: [...motion.groups, { id: "rod", name: "Rod", kind: "slide" as const }, { id: "lever", name: "Lever", kind: "turn" as const }], steps: [] as MotionStep[] };
    const lines = changeLines(line as never, [], [
      { id: "rod", before: {}, after: { pinnedTo: { group: "lever", at: [52.4, -73, 0] } } },
      { id: "rod", before: { pinnedTo: { group: "lever", at: [0.2, 0, 0] } }, after: { pinnedTo: { group: "lever", at: [0.3, 0, 0] } } },
      { id: "rod", before: { pinnedTo: { group: "lever", at: [10, 0, 0] } }, after: {} },
    ]);
    expect(lines).toEqual(["Rod: pinned to Lever at [52.4, -73, 0] mm", "Rod: pinned to Lever at [0.2, 0, 0] → [0.3, 0, 0] mm", "Rod: no longer pinned"]);
  });

  describe("says every change you are asked to accept", () => {
    const own = { speedUp: 0.1, slowDown: 0.1 };
    const of = (before: Partial<MotionStep>, after: Partial<MotionStep>, steps: MotionStep[] = []) => changeLines({ ...motion, steps } as never, [{ id: "s1", before: { ...step, ...before } as MotionStep, after: { ...step, ...after } as MotionStep }])[0];

    it("a profile's own corners, and how soft they are", () => {
      expect(of({ profile: own }, { profile: { speedUp: 0.4, slowDown: 0.4 } })).toBe("Stopper: custom (10% accelerating, 10% decelerating) → custom (40% accelerating, 40% decelerating) profile");
      expect(of({ profile: own }, { profile: { ...own, soft: 0.5 } })).toBe("Stopper: custom (10% accelerating, 10% decelerating) → custom (10% accelerating, 10% decelerating, 50% S-curve) profile");
      expect(of({ profile: own }, { profile: { ...own, slowDown: 0.104 } })).toBe("Stopper: custom (10% accelerating, 10% decelerating) → custom (10% accelerating, 10.4% decelerating) profile");
      expect(of({}, { profile: { speedUp: 0.3, slowDown: 0.2 } })).toBe("Stopper: air → custom (30% accelerating, 20% decelerating) profile");
    });

    it("a wait to 0.01 s, and which step of the same group it starts after", () => {
      expect(of({ start: { first: true, wait: 0.2 } }, { start: { first: true, wait: 0.15 } })).toBe("Stopper: starts first, wait 0.2\u00a0s → first, wait 0.15\u00a0s");
      const before = (id: string, to: number): MotionStep => ({ ...step, id, to });
      expect(of({ start: { after: "up" } }, { start: { after: "down" } }, [before("up", 25), before("down", 0)])).toBe("Stopper: starts after Stopper to 25 mm → after Stopper to 0 mm");
    });

    it("a small step from one number to another", () => {
      expect(of({ time: 0.201 }, { time: 0.204, to: 25.04 })).toBe("Stopper: time 0.201 → 0.204 s, to 25 → 25.04 mm");
      const line = { belts: [], groups: [...motion.groups, { id: "lever", name: "Lever", kind: "turn" as const }], steps: [] as MotionStep[] };
      expect(
        changeLines(line as never, [], [
          { id: "stop1", before: { carries: { from: 10 }, startsAt: 5 }, after: { carries: { from: 10.04 }, startsAt: 5.01 } },
          { id: "stop1", before: { pinnedTo: { group: "lever", at: [0.2, 0, 0] } }, after: { pinnedTo: { group: "lever", at: [0.24, 0, 0] } } },
        ]),
      ).toEqual(["Stopper: carries from 10 → 10.04 mm, starts at 5 → 5.01 mm", "Stopper: pinned to Lever at [0.2, 0, 0] → [0.24, 0, 0] mm"]);
    });

    it("a copy that starts at another station, on something else or with another name", () => {
      const line = { belts: [], groups: [...motion.groups, { id: "pallet-1", name: "Pallet 1", kind: "carried" as const, on: "stop1" }], steps: [] as MotionStep[] };
      const copy = { id: "pallet-2", at: "Station 1" };
      const copies = (before: object[], after: object[]) => changeLines(line as never, [], [{ id: "pallet-1", before: { on: "stop1", copies: before }, after: { on: "stop1", copies: after } } as never])[0];
      expect(copies([copy], [{ ...copy, at: "Station 5" }])).toBe("Pallet 1: pallet-2 starts at Station 1 → Station 5");
      expect(copies([copy], [{ ...copy, on: "ground" }])).toBe("Pallet 1: pallet-2 starts on the ground");
      expect(copies([{ ...copy, on: "ground" }], [copy])).toBe("Pallet 1: pallet-2 starts on Stopper");
      expect(copies([copy], [{ ...copy, name: "Spare" }])).toBe("Pallet 1: pallet-2 is now named Spare");
      expect(copies([], [{ ...copy, on: "ground" }])).toBe("Pallet 1: adds pallet-2 at Station 1 on the ground");
    });
  });
});
