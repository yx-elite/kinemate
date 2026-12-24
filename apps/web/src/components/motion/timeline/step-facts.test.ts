import type { Group, MotionStep, StepTime } from "@kinemate/schema";
import { expect, test } from "vitest";
import { factOf, gridTimes, kindOf, shortWhy, startedBy } from "./step-facts";

const motion = { groups: [{ id: "arm", name: "Arm", kind: "turn" }, { id: "lift", name: "Lift", kind: "slide" }, { id: "pallet", name: "Pallet", kind: "carried" }, { id: "box", name: "Box", kind: "carried" }] as Group[] };
const step = (more: object) => ({ id: "s", start: { first: true }, time: 1, by: "you", ...more }) as unknown as MotionStep;
const said = (more: object, from = 0) => {
  const { name, value } = factOf(motion, step(more), from, (id) => motion.groups.find((group) => group.id === id)?.name ?? id);
  return `${name}: ${value}`;
};

test("says what a move does, from where to where", () => {
  expect(said({ do: "move", group: "arm", to: 36.35 }, 30.4)).toBe("Turns: 30.4° → 36.4°");
  expect(said({ do: "move", group: "arm", to: 0 })).toBe("Stays at: 0°");
  expect(said({ do: "move", group: "lift", to: 25 })).toBe("Extends: 0 → 25 mm");
  expect(said({ do: "move", group: "lift", to: 0 }, 1200)).toBe("Retracts: 1,200 → 0 mm");
  expect(said({ do: "move", group: "lift", to: 25 }, 25)).toBe("Stays at: 25 mm");
});

test("says where a belt runs and who takes a thing", () => {
  expect(said({ do: "run", belt: "top", to: "Lift station" })).toBe("Runs to: Lift station");
  expect(said({ do: "run", belt: "top" })).toBe("Runs: Forward");
  expect(said({ do: "pass", thing: "box", to: "lift" })).toBe("Passes to: Lift");
  expect(said({ do: "pass", thing: "box", to: "pallet" })).toBe("Goes onto: Pallet");
  expect(said({ do: "pass", thing: "box", to: "away" })).toBe("Leaves: The machine");
  expect(said({ do: "pass", thing: "box", to: "ground" })).toBe("Is set down: On the ground");
  expect(said({ do: "pass", thing: "box", to: "ground", at: "Infeed" })).toBe("Is set down: Infeed");
});

test("knows what moves in a step", () => {
  expect([step({ do: "run", belt: "top" }), step({ do: "pass", thing: "box", to: "lift" }), step({ do: "move", group: "arm", to: 1 }), step({ do: "move", group: "gone", to: 1 })].map((at) => kindOf(motion, at))).toEqual(["belt", "carried", "turn", "slide"]);
});

test("lists the steps that wait for a step, the first to start on top", () => {
  const steps = [step({ id: "a" }), step({ id: "late", start: { after: "a", wait: 2 } }), step({ id: "soon", start: { with: "a" } }), step({ id: "other", start: { after: "soon" } })];
  const times = new Map<string, StepTime>(Object.entries({ a: 0, late: 3, soon: 0, other: 1 }).map(([id, start]) => [id, { start, end: start + 1 }]));
  expect(startedBy(steps, { times }, "a").map((at) => at.id)).toEqual(["soon", "late"]);
  expect(startedBy(steps, { times }, "other")).toEqual([]);
});

test("a short reason stands under the name, with no full stop, and a long one doesn't", () => {
  const why = (words?: string) => shortWhy(step({ why: words }));
  expect(why("Down to pick.")).toBe("Down to pick");
  expect(why("Clamps the box. Then waits.")).toBe("Clamps the box. Then waits.");
  expect(why("The stopper has to be up before the pallet comes, or it runs past.")).toBeUndefined();
  expect(why()).toBeUndefined();
});

test("the graph's grid has round times, never more than ten columns", () => {
  expect(gridTimes(0.5)).toEqual([0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45]);
  expect(gridTimes(1.2)).toEqual([0.2, 0.4, 0.6, 0.8, 1]);
  expect(gridTimes(10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(gridTimes(10.1)).toEqual([2, 4, 6, 8, 10]);
  expect(gridTimes(0)).toEqual([]);
});
