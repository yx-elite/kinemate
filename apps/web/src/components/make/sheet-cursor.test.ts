import type { Resolved } from "@kinemate/make";
import { expect, test } from "vitest";
import { drawnIn, paceOf } from "./sheet-cursor";

const part = (id: string, wide: number, stands = 0) => ({ id, name: id, blocks: [{ shape: "box", from: [0, 0, 0], to: [wide, 1, 1] }], features: [], ports: [], stock: null, copies: [{ id, place: [stands] }] });
const machine = (...parts: ReturnType<typeof part>[]) => ({ parts }) as unknown as Resolved;

test("the cursor goes to what a step brought, else to what it changed, and never to a part that only moved", () => {
  const was = machine(part("base", 300), part("post", 40));
  expect(drawnIn(null, was)).toEqual(["base", "post"]);
  expect(drawnIn(was, machine(part("base", 320), part("post", 40), part("table", 400)))).toEqual(["table"]);
  expect(drawnIn(was, machine(part("base", 320), part("post", 40, 20)))).toEqual(["base"]);
  expect(drawnIn(was, machine(part("base", 300), part("post", 40, 20)))).toEqual([]);
});

test("many parts at once take little longer than a few", () => {
  expect(paceOf(1)).toBe(300);
  expect(paceOf(20) * 20).toBe(1100);
});
