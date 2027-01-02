import { expect, it } from "vitest";
import { followScrews } from "./screws.ts";
import type { Resolved } from "./resolve.ts";
import { stockPart } from "./stock.ts";

it("gives a cylinder what you order it by, only where the maker's sheet says how, and says which sizes are our own", () => {
  const festo = stockPart("cylinder_body", { bore: 32, stroke: 300 });
  expect(festo.sizes.code).toBe("DSBC-32-300-PPVA-N3");
  expect(stockPart("compact_cylinder_body", { bore: 32, stroke: 50 }).sizes.code).toBe("ADN-32-50-I-P-A");
  const smc = stockPart("cylinder_body", { bore: 32, stroke: 300, maker: "SMC" });
  expect(smc.sizes.code).toBeUndefined();
  expect(smc.sizes.cushion).toBe(0);
  expect(smc.source).toContain("are our own");
});

it("lets what is screwed on a rod start at the nut's face", () => {
  const tip = (nut?: string) => stockPart("cylinder_rod", { bore: 40, stroke: 100, ...(nut && { nut }) }).ports.find(({ name }) => name === "tip")!.at;
  // A plan from before the nut keeps its heights.
  expect(tip()).toEqual([0, 0, 28.7]);
  expect(tip("yes")).toEqual([0, 0, 28.7 + 6]);
});

it("counts a thread from where it starts, not from the wide hole before it", () => {
  const place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  // A plate of 10 mm on a compact cylinder, whose threads start 5 mm in, and a screw on top of the plate.
  const machine = (length: number, start: number | null) =>
    ({
      parts: [
        { id: "body", kind: "bought", box: { from: [-20, -20, -50], to: [20, 20, 0] }, ports: [{ spots: [[0, 0, 0]], out: [0, 0, 1], hole: { d: 5, thread: "M6", depth: 26, head: start && { d: 9, depth: start } } }], copies: [{ id: "body", part: "body", place }] },
        { id: "screw", kind: "bought", stock: { item: "socket_screw", sizes: { thread: "M6", length, d: 6 } }, ports: [], copies: [{ id: "screw", part: "screw", place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 10] }] },
      ],
    }) as unknown as Resolved;
  expect(followScrews(machine(20, null)).ends[0]!.engaged).toBe(10);
  expect(followScrews(machine(20, 5)).ends[0]!.engaged).toBe(5);
  expect(followScrews(machine(20, 5)).problems[0]!.text).toContain("only 5.0 mm into the thread");
  expect(followScrews(machine(25, 5)).problems).toEqual([]);
});

it("gives a guided cylinder only with a stroke of the sheet, and the code to order it by", () => {
  const body = stockPart("guided_cylinder_body", { bore: 32, stroke: 50 });
  expect([body.sizes.code, body.by]).toEqual(["DFM-32-50-P-A-GF", "maker"]);
  expect(body.source).toContain("pages 32 and 33");
  expect(() => stockPart("guided_cylinder_plate", { bore: 40, stroke: 30 })).toThrow("25, 50, 80, 100, 125, 160, 200, not 30");
  // Two rows of two threads, 40 mm apart, and the plate's face 16 mm before the body.
  expect(body.ports.find(({ name }) => name === "mount_holes")!.spots).toEqual([[-21.5, 20], [21.5, 20], [-21.5, -20], [21.5, -20]]);
  expect(stockPart("guided_cylinder_plate", { bore: 32, stroke: 50 }).ports.find(({ name }) => name === "face")!.at[2]).toBe(16);
});

it("keeps the guessed outline of a rotary drive for an older plan, and says that it is one", () => {
  expect(stockPart("rotary_drive_body", { torque: 15 })).toMatchObject({ by: "outline", sizes: { w: 80, h: 90 } });
  expect(stockPart("rotary_drive_body", { size: 35 })).toMatchObject({ by: "maker", sizes: { code: "DRRD-35-180-FH-Y9A", h: 63 } });
});
