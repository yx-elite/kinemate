import { describe, expect, it } from "vitest";
import { airOf } from "./room.ts";
import { layOut, sheetOf } from "./sheet.ts";
import { placed, smallPlan } from "./plan.test-data.ts";
import { point } from "./matrix.ts";
import { posesAt } from "./pose.ts";
import { resolvePlan, resolveSoFar } from "./resolve.ts";

describe("resolvePlan", () => {
  it("puts parts face to face, one copy for each hole they sit on", () => {
    const machine = placed(smallPlan());
    const copies = new Map(machine.parts.flatMap((part) => part.copies.map((copy) => [copy.id, copy])));
    expect(point(copies.get("cover#1")!.place, [0, 0, 0])).toEqual([0, 0, 20]);
    expect(["screw#1", "screw#2"].map((id) => point(copies.get(id)!.place, [0, 0, 0]))).toEqual([[-25, 0, 30], [25, 0, 30]]);
    expect(copies.get("screw#2")!.on).toBe("cover#1");
  });

  it("works the sizes out from others, so a changed size moves what hangs on it", () => {
    const wide = placed(smallPlan((plan) => (plan.sizes[0]!.value = 100)));
    expect(wide.parts[2]!.copies.map((copy) => point(copy.place, [0, 0, 0])[0])).toEqual([-35, 35]);
  });

  it("refuses a size outside its limits and sizes that need each other", () => {
    expect(resolvePlan(smallPlan((plan) => (plan.sizes[0]!.value = 500))).problems[0]!.text).toMatch(/120/);
    expect(resolvePlan(smallPlan((plan) => plan.derived.push({ name: "a", label: "A", is: "b", unit: "mm" }, { name: "b", label: "B", is: "a", unit: "mm" }))).machine).toBeNull();
  });

  it("says when a part got copies that stand in each other, because it sits on many of one kind", () => {
    const feet = smallPlan((plan) => {
      plan.parts[2]!.places = [{ port: "seat", on: "cover.holes" }];
      plan.parts[3]!.places = [{ port: "under", on: "screw.seat", gap: 6 }];
      plan.parts[3]!.blocks = [{ shape: "box", from: [-60, -10, 0], to: [60, 10, 10] }];
    });
    expect(resolvePlan(feet).problems).toEqual([{ about: "slide", text: 'two of its 2 copies stand in each other. It sits on "screw.seat", and "screw" stands there 2 times, so it got a copy on each. Name one of them, such as "screw#1.seat"' }]);
  });

  it("moves only what sits on the moving part", () => {
    const machine = placed(smallPlan());
    const poses = posesAt(machine, { up: 30 });
    expect(Object.keys(poses)).toEqual(["slide#1"]);
    expect(point(poses["slide#1"]!, [1, 2, 3])).toEqual([1, 2, 33]);
  });

  it("turns a part about its own place", () => {
    const machine = placed(smallPlan((plan) => Object.assign(plan.joints[0]!, { kind: "turn", part: "slide", to: 90 }, plan.cycle.splice(0) && {})));
    const turned = point(posesAt(machine, { up: 90 })["slide#1"]!, [10, 0, 5]);
    expect(turned.map((value) => Number(value.toFixed(6)))).toEqual([0, 10, 5]);
  });
});

describe("resolveSoFar", () => {
  it("draws what can stand, and says what waits and what is wrong", () => {
    const { machine, open, faults } = resolveSoFar(
      smallPlan((plan) => {
        plan.derived = [];
        plan.parts[3]!.blocks = [{ shape: "box", from: [0, 0, 0], to: [10, 10, 0] }];
      }),
    );
    // Without the pitch of its screws the base has no holes yet, and all that stands on it waits with it.
    expect(machine).toBeNull();
    expect(open.map(({ about, text }) => `${about} ${text}`)).toContain('base port "threads": there is no size "pitch"');
    expect(faults).toEqual([{ about: "slide", text: "block 1: a box block has no thickness" }]);
  });

  it("leaves out only what waits", () => {
    const { machine, open, faults } = resolveSoFar(smallPlan((plan) => plan.parts.splice(1, 1)));
    expect(machine!.parts.map(({ id }) => id)).toEqual(["base"]);
    expect(open.map(({ about }) => about)).toEqual(["screw", "slide", "up", "rise"]);
    expect(faults).toEqual([]);
  });
});

describe("the plan as a drawing", () => {
  it("has the machine's sizes, and how far it reaches", () => {
    const { rest, far } = sheetOf(placed(smallPlan()));
    expect([rest.from, rest.to]).toEqual([[-40, -40, 0], [40, 40, 40]]);
    expect(far.to[2]).toBe(90);
  });

  it("keeps all its words and numbers on the paper, and its numbers apart", () => {
    const sheet = layOut(sheetOf(placed(smallPlan())), { width: 900, height: 600 });
    for (const { to } of sheet.balloons) {
      expect(to[0]).toBeGreaterThan(0);
      expect(to[0]).toBeLessThan(900);
      expect(to[1]).toBeGreaterThan(0);
      expect(to[1]).toBeLessThan(600);
    }
    sheet.balloons.forEach((a, i) => sheet.balloons.slice(i + 1).forEach((b) => expect(Math.hypot(a.to[0] - b.to[0], a.to[1] - b.to[1])).toBeGreaterThan(18)));
    expect(sheet.balloons.map(({ part }) => part).sort()).toEqual(["base", "cover", "slide"]);
  });

  it("stands in the middle with clear air round its numbers and sizes, in a wide window and a narrow one", () => {
    for (const size of [{ width: 1040, height: 780 }, { width: 645, height: 780 }]) {
      const laid = layOut(sheetOf(placed(smallPlan())), size);
      const spots = [...laid.views.flatMap(({ drawn, title }) => [title, ...drawn.flatMap(({ points }) => points)]), ...laid.dims.flatMap(({ a, b }) => [a, b]), ...laid.balloons.map(({ at }) => at), ...laid.arcs.flatMap(({ points }) => points)];
      const { side, top } = airOf(size);
      for (const [i, long, air] of [[0, size.width, side], [1, size.height, top]] as const) {
        const [from, to] = [Math.min(...spots.map((one) => one[i])), long - Math.max(...spots.map((one) => one[i]))];
        expect(from).toBeGreaterThan(air - 2);
        expect(to).toBeGreaterThan(air - 2);
        expect(Math.abs(from - to)).toBeLessThan(16);
      }
    }
  });
});
