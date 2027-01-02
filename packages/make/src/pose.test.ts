import { describe, expect, it } from "vitest";
import { playedFor } from "./maker.ts";
import { point, SAME } from "./matrix.ts";
import { farthestApart, pickPlan, placed, smallPlan } from "./plan.test-data.ts";
import { closeMoments, cycleOf, jointsAt, moments, reachOf } from "./pose.ts";
import { type Resolved, resolvePlan } from "./resolve.ts";

const middle = (machine: Resolved, part: string, seconds: number) => point(cycleOf(machine).at(seconds)[`${part}#1`] ?? SAME, point(machine.parts.find(({ id }) => id === part)!.copies[0]!.place, [0, 0, 0])).map(Math.round);
const problems = (change: Parameters<typeof pickPlan>[0]) => resolvePlan(pickPlan(change)).problems.map(({ about, text }) => `${about}: ${text}`).join("\n");

describe("the cycle", () => {
  it("takes along every part that hangs on a moving one, by the same move", () => {
    const machine = placed(smallPlan((plan) => (plan.joints[0]!.part = "cover")));
    const moves = cycleOf(machine).at(2);
    expect(Object.keys(moves).sort()).toEqual(["cover#1", "screw#1", "screw#2", "slide#1"]);
    for (const move of Object.values(moves)) expect(move).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 50]);
  });

  it("carries what it took, leaves it where it let go, and goes home empty", () => {
    const machine = placed(pickPlan());
    const where = (seconds: number) => [middle(machine, "plate", seconds), middle(machine, "pad", seconds)];
    expect(where(0)).toEqual([[150, 0, 20], [150, 0, 30]]);
    expect(where(2)).toEqual([[150, 0, 70], [150, 0, 80]]);
    expect(where(3)).toEqual([[0, 150, 70], [0, 150, 80]]);
    expect(where(4)).toEqual([[0, 150, 20], [0, 150, 30]]);
    expect(where(8)).toEqual([[0, 150, 20], [150, 0, 30]]);
    // What lies on it goes along.
    const moves = cycleOf(machine).at(8);
    expect(moves["label#1"]).toEqual(moves["plate#1"]);
  });

  it("is the same in the check as in the motion of the finished module", () => {
    for (const machine of [placed(pickPlan()), placed(smallPlan((plan) => (plan.joints[0]!.part = "cover")))]) expect(farthestApart(machine)).toBeLessThan(0.01);
  });

  it("has room for the product too, wherever it goes", () => {
    const { from, to } = reachOf(placed(pickPlan((plan) => (plan.parts[5]!.blocks = [{ shape: "box", from: [-100, -20, 0], to: [200, 20, 10] }]))));
    expect([from, to].map((corner) => corner.map(Math.round))).toEqual([[-200, -200, 0], [350, 350, 200]]);
  });

  it("looks at a wide turn often enough", () => {
    expect(moments(placed(pickPlan())).filter((at) => at > 2 && at < 3)).toHaveLength(14);
  });
});

describe("a part that changes hands", () => {
  it("is refused when it can't be", () => {
    const step = { time: 1, why: "As asked" };
    expect(problems((plan) => Object.assign(plan.cycle[0]!, { by: "hand" }))).toContain('take: there is no "hand" in the machine');
    expect(problems((plan) => Object.assign(plan.cycle[0]!, { by: "label" }))).toContain('"label#1" hangs on "plate#1" itself');
    expect(problems((plan) => Object.assign(plan.cycle[0]!, { by: "base" }))).toContain('"base#1" has "plate#1" already');
    expect(problems((plan) => Object.assign(plan.cycle[0]!, { hold: "arm", by: "base" }))).toContain("so no joint can move it");
    expect(problems((plan) => Object.assign(plan.cycle[0]!, { hold: "head", by: "base" }))).toContain("no joint can move it");
    expect(problems((plan) => plan.cycle.push({ ...step, id: "again", hold: "column", by: "base" }))).toContain('which hangs on "column#1"');
    expect(problems((plan) => plan.parts[4]!.places.push({ port: "top", on: "arm.hand", shift: [20, 0] }))).toContain('say which one holds it, such as "pad#1"');
  });

  it("goes to the check with all that is one piece with who takes it", () => {
    const { hands } = playedFor(placed(pickPlan()));
    expect(hands.map(({ step, thing, by, one }) => [step, thing, by, one])).toEqual([
      ["take", "plate#1", "pad#1", ["arm#1", "pad#1"]],
      ["let_go", "plate#1", "base#1", ["base#1", "column#1"]],
    ]);
  });
});

describe("how closely the clash check looks", () => {
  /** How far the slide goes at most between two looks. */
  const farthest = (machine: Resolved, looks: readonly number[]) => {
    const at = looks.map((seconds) => jointsAt(machine, seconds)[machine.joints[0]!.id]!);
    return Math.max(...at.slice(1).map((mm, k) => Math.abs(mm - at[k]!)));
  };
  const long = () => placed(smallPlan((plan) => {
    plan.joints[0]!.to = 1000;
    plan.cycle = plan.cycle!.map((step) => ("to" in step && step.to !== 0 ? { ...step, to: 1000 } : step));
  }));

  it("sees a thin post on a long slide", () => {
    const machine = long();
    expect(farthest(machine, moments(machine))).toBeGreaterThan(90);
    const { looks, apart } = closeMoments(machine);
    expect(apart).toBeLessThanOrEqual(10);
    expect(farthest(machine, looks)).toBeLessThanOrEqual(apart + 0.5);
    expect(looks).toEqual([...new Set(looks)].sort((a, b) => a - b));
    expect(looks.length).toBeLessThanOrEqual(400);
  });

  it("says so when it looks less closely", () => {
    const machine = long();
    machine.steps = machine.steps.map((step) => ({ ...step, to: step.to * 20 }));
    const { looks, apart } = closeMoments(machine);
    expect(looks.length).toBeLessThanOrEqual(400);
    expect(apart).toBeGreaterThan(5);
  });
});
