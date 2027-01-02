import { layOut, sheetOf } from "@kinemate/make";
import { expect, it } from "vitest";
import { placed, smallPlan } from "../../../../../packages/make/src/plan.test-data.ts";
import { facesOf, foldOf, linesOf } from "./sheet-fold";

type Drawn = Parameters<typeof linesOf>[0][number];
const square = (kind: Drawn["kind"], x: number, y: number, size: number): Drawn => ({ part: "a", kind, points: [[x, y], [x + size, y], [x + size, y + size], [x, y + size]] });
const length = (lines: Float32Array) => Array.from({ length: lines.length / 6 }, (_, k) => Math.hypot(lines[k * 6 + 3]! - lines[k * 6]!, lines[k * 6 + 4]! - lines[k * 6 + 1]!)).reduce((sum, one) => sum + one, 0);

it("keeps only what shows from under a body that lies over it", () => {
  // The second square covers a corner of the first: 5 mm of two of its sides.
  expect(length(linesOf([square("body", 0, 0, 10), square("body", 5, 5, 10)], 1).body)).toBeCloseTo(70, 1);
  // Right under it nothing shows, and what has no fill covers nothing.
  expect(length(linesOf([square("body", 2, 2, 5), square("body", 0, 0, 10)], 1).body)).toBeCloseTo(40, 1);
  expect(length(linesOf([square("body", 0, 0, 10), square("product", 5, 5, 10)], 1).body)).toBeCloseTo(40, 1);
  // Two bodies with one edge draw it once, or it would be darker than on the page.
  expect(length(linesOf([square("body", 0, 0, 10), square("body", 0, 0, 10)], 1).body)).toBeCloseTo(40, 1);
  expect(length(linesOf([square("body", 0, 0, 10), square("body", 10, 0, 10)], 1).body)).toBeCloseTo(70, 1);
});

it("dashes as the page does", () => {
  // 4 of every 7 pixels show, and here a pixel is half a mm.
  expect(length(linesOf([square("far", 0, 0, 70)], 2).far) / 280).toBeCloseTo(4 / 7, 1);
});

it("says where each view stands from the top view, in the scale of the page", () => {
  const sheet = sheetOf(placed(smallPlan()));
  const laid = layOut(sheet, { width: 900, height: 700 });
  const fold = foldOf(sheet, laid, { left: 100, top: 50 });
  for (const view of laid.views) {
    const { by } = fold.views.find(({ id }) => id === view.id)!;
    expect(fold.zero[0] + by[0] * fold.scale).toBeCloseTo(view.zero[0] + 100);
    expect(fold.zero[1] - by[1] * fold.scale).toBeCloseTo(view.zero[1] + 50);
  }
});

it("covers with each body just its own face", () => {
  const faces = facesOf([square("body", 2, 3, 10), square("product", 0, 0, 50)]);
  let area = 0;
  for (let k = 0; k < faces.length; k += 9) area += ((faces[k + 3]! - faces[k]!) * (faces[k + 7]! - faces[k + 1]!) - (faces[k + 6]! - faces[k]!) * (faces[k + 4]! - faces[k + 1]!)) / 2;
  expect(area).toBeCloseTo(100);
});
