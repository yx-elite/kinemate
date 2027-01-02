import type { PlanPart } from "@kinemate/schema";
import { expect, it } from "vitest";
import { partOf, sizesOf } from "./resolve.ts";
import { tubeFaults } from "./weldment.ts";

const box = (from: number[], to: number[], name?: string) => ({ shape: "box", from, to, name }) as NonNullable<PlanPart["blocks"]>[number];
const made = (blocks: PlanPart["blocks"], more: Partial<PlanPart> = {}) =>
  partOf({ id: "post", name: "Post", kind: "made", does: "Holds the drive.", colour: "frame", material: "S235JR", blocks, ports: [{ name: "bottom", at: [0, 0, 0], out: "-z" }], places: [{ port: "bottom", on: "ground" }], ...more } as PlanPart, sizesOf({ sizes: [], derived: [] }));
const foot = box([-90, -90, 0], [90, 90, 15], "Foot plate");
const tube = (b: number, t: number) => ({ shape: "tube", name: "Column", at: [0, 0, 15], axis: "+z", length: 400, b, t }) as NonNullable<PlanPart["blocks"]>[number];

it("says what to cut for a welded part, with the metal that is milled away after welding", () => {
  const mount = { name: "mount", at: [0, 0, 430], out: "+z", controls: [{ kind: "parallelism", tol: 0.1, to: ["A"], why: "The drive stands straight." }] };
  const part = made([foot, tube(100, 5), box([-60, -60, 415], [60, 60, 430], "Cap")], { ports: [{ name: "bottom", at: [0, 0, 0], out: "-z", datum: { letter: "A", why: "Stands on it." } }, mount] as PlanPart["ports"] });
  expect(part.weldment!.pieces.map(({ name, size, length, material, kg }) => [name, size, length, material, Number(kg!.toFixed(1))])).toEqual([
    ["Foot plate", "180 x 180 x 15 (+3)", null, "S235JR", 3.8],
    ["Column", "100 x 100 x 5 EN 10219-2", 400, "S235JRH", 5.8],
    ["Cap", "120 x 120 x 15 (+3)", null, "S235JR", 1.7],
  ]);
  // The weld follows the thinner of the two, and is never thinner than the thicker one asks.
  expect(part.weldment!.throats[0]![1]).toBe(3.5);
});

it("names the tube for four plates round a hollow, and for a size nobody sells", () => {
  const walls = [box([-50, -50, 15], [50, -45, 400]), box([-50, 45, 15], [50, 50, 400]), box([-50, -45, 15], [-45, 45, 400]), box([45, -45, 15], [50, 45, 400])];
  expect(tubeFaults([made([foot, ...walls], { how: "welded" })])).toMatchObject([{ about: "post", may: { rule: "tube" }, text: expect.stringContaining("100 x 100 x 5") }]);
  expect(tubeFaults([made([foot, tube(97, 5)])])[0]!.text).toContain("no shop keeps a tube 97 x 97 x 5");
  expect(tubeFaults([made([foot, tube(100, 5)])])).toEqual([]);
  // An open tray has a hollow too, and is none.
  expect(tubeFaults([made([box([0, 0, 0], [100, 60, 10]), box([0, 0, 10], [10, 60, 40]), box([90, 0, 10], [100, 60, 40])])])).toEqual([]);
});
