import { cycleOf, type Resolved } from "@kinemate/make";
import { expect, test } from "vitest";
import { pickPlan, placed, smallPlan } from "../../../../../packages/make/src/plan.test-data";
import { createMakeParts } from "../../../../../packages/viewer/src/make-parts";
import { shownPart } from "./use-placed";

/** What the 3D view really draws at `seconds`: where each copy stands, in mm. */
function drawnAt(machine: Resolved, seconds: number): Record<string, number[]> {
  const stage = createMakeParts(false, true);
  stage.set(machine.parts.map((part) => shownPart(part, "waiting", null)), 0, true);
  stage.pose(cycleOf(machine).at(seconds));
  return Object.fromEntries(
    machine.parts.flatMap((part) =>
      stage.allOf(part.id).map(({ mesh, copy = 0 }, k) => {
        const { array } = (mesh as unknown as { instanceMatrix: { array: ArrayLike<number> } }).instanceMatrix;
        return [`${part.id}#${k + 1}`, [12, 13, 14].map((at) => Math.round(array[copy * 16 + at]!))];
      }),
    ),
  );
}

test("every part that hangs on a joint's part moves with it by the same way", () => {
  const machine = placed(smallPlan((plan) => (plan.joints[0]!.part = "cover")));
  const [rest, end] = [drawnAt(machine, 0), drawnAt(machine, 2)];
  expect(Object.fromEntries(Object.keys(rest).map((id) => [id, end[id]!.map((value, k) => value - rest[id]![k]!)]))).toEqual({ "base#1": [0, 0, 0], "cover#1": [0, 0, 50], "screw#1": [0, 0, 50], "screw#2": [0, 0, 50], "slide#1": [0, 0, 50] });
});

test("the product goes along with the arm that took it, and stays where it was let go", () => {
  const machine = placed(pickPlan());
  expect([0, 2, 3, 4, 8].map((seconds) => drawnAt(machine, seconds)["plate#1"])).toEqual([[150, 0, 20], [150, 0, 70], [0, 150, 70], [0, 150, 20], [0, 150, 20]]);
});
