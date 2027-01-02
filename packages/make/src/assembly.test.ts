import { expect, test } from "vitest";
import { apartAt, assemblyOf } from "./assembly.ts";
import { times } from "./matrix.ts";
import { placed, smallPlan } from "./plan.test-data.ts";
import { placedBox } from "./resolve.ts";

const machine = placed(smallPlan());
const assembly = assemblyOf(machine);
const standing = (done: number) => {
  const moves = apartAt(assembly, done);
  return machine.parts.flatMap((part) => part.copies.map((copy) => ({ id: copy.id, box: placedBox(part.box, times(moves[copy.id]!, copy.place)) })));
};

test("pulled apart no part stands in another, and at the end all are home", () => {
  const boxes = standing(0);
  const inOther = boxes.flatMap((a, k) => boxes.slice(k + 1).filter((b) => [0, 1, 2].every((i) => a.box.to[i]! > b.box.from[i]! + 0.02 && b.box.to[i]! > a.box.from[i]! + 0.02)).map((b) => `${a.id} ${b.id}`));
  expect(inOther).toEqual([]);
  for (const { from, to } of boxes.map(({ box }) => box)) for (const i of [0, 1, 2]) expect(from[i]! >= assembly.reach.from[i]! - 0.01 && to[i]! <= assembly.reach.to[i]! + 0.01).toBe(true);
  expect(Object.values(apartAt(assembly, assembly.steps.length)).every((move) => move[3] === 0 && move[7] === 0 && move[11] === 0)).toBe(true);
});

test("nothing is put on before what it sits on", () => {
  const order = new Map(assembly.steps.flatMap(({ copies }, k) => copies.map((id) => [id, k])));
  for (const copy of assembly.copies) if (order.has(copy.id) && order.has(copy.on ?? "")) expect(order.get(copy.on!)).toBeLessThan(order.get(copy.id)!);
});

test("what is left out of it takes no step, and goes along with the part it holds", () => {
  const top = assembly.steps.at(-1)!.part;
  const without = assemblyOf(machine, new Set([top]));
  expect(without.steps.some(({ part }) => part === top)).toBe(false);
  const moves = apartAt(without, 0);
  const { id, on } = without.copies.find(({ part }) => part === top)!;
  expect(moves[id]).toEqual(moves[on!]);
});
