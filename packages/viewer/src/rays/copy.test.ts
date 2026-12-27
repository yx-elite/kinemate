import { BoxGeometry, BufferGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { expect, it } from "vitest";
import { isTimber } from "./copy.ts";

it("takes a brown plank or a pallet for wood, and a brown box for cardboard", () => {
  expect(isTimber(new BoxGeometry(1.2, 0.1, 0.02))).toBe(true);
  expect(isTimber(new BoxGeometry(0.4, 0.3, 0.3))).toBe(false);
  // Three boards on a square, with gaps between them.
  const boards = [-0.4, 0, 0.4].map((x) => new BoxGeometry(0.2, 1, 0.1).translate(x, 0, 0));
  expect(isTimber(mergeGeometries(boards) as BufferGeometry)).toBe(true);
});
