import { boxOfBlock, placedBox, point, type Resolved } from "@kinemate/make";
import { expect, it } from "vitest";
import { placed, smallPlan } from "../../../../../packages/make/src/plan.test-data.ts";
import { apartAt, explodedOf } from "./ways-apart";

const machine = placed(smallPlan());
const NONE: ReadonlySet<string> = new Set();
/** The boxes of every copy where `at` has it. */
const boxesAt = (of: Resolved, at: ReturnType<typeof apartAt>) =>
  of.parts.flatMap((part) => part.copies.map(({ id, place }) => ({ id, boxes: part.blocks.map((block) => placedBox(boxOfBlock(block), place)).map(({ from, to }) => ({ from: point(at[id]!, from), to: point(at[id]!, to) })) })));
const meet = (a: { from: readonly number[]; to: readonly number[] }, b: typeof a) => [0, 1, 2].every((i) => a.to[i]! - b.from[i]! > 0.5 && b.to[i]! - a.from[i]! > 0.5);

it("stands every part clear of the others, and puts each back where it was", () => {
  const exploded = explodedOf(machine, NONE);
  const all = boxesAt(machine, apartAt(exploded, 0));
  const met = all.flatMap((a, k) => all.slice(k + 1).filter((b) => a.boxes.some((mine) => b.boxes.some((theirs) => meet(mine, theirs)))).map((b) => `${a.id} ${b.id}`));
  expect(met).toEqual([]);
  expect(Object.values(apartAt(exploded, exploded.long)).every((move) => Math.hypot(move[3], move[7], move[11]) < 1e-6)).toBe(true);
  expect(exploded.steps.length).toBeGreaterThan(1);
});

it("takes what sits on a part along with it, a hidden screw too, which has no step of its own", () => {
  const screw = machine.parts.find(({ id }) => id.startsWith("screw"))!;
  const exploded = explodedOf(machine, new Set([screw.id]));
  expect(exploded.steps.some(({ part }) => part === screw.id)).toBe(false);
  const at = apartAt(exploded, 0);
  for (const { id, on } of screw.copies) expect(at[id]).toEqual(at[on!]);
});
