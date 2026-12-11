import { type BufferGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { bevelledCube } from "./cube-shape.ts";

const FACES = [
  { side: [1, 0, 0], right: [0, 1, 0], up: [0, 0, 1] },
  { side: [-1, 0, 0], right: [0, -1, 0], up: [0, 0, 1] },
  { side: [0, 1, 0], right: [-1, 0, 0], up: [0, 0, 1] },
  { side: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  { side: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] },
  { side: [0, 0, -1], right: [1, 0, 0], up: [0, -1, 0] },
];
const CUT = { bevel: 0.06, corner: 0.06, seam: 0.016 };

const corners = (shape: BufferGeometry, from = 0, count = shape.getAttribute("position").count) =>
  [...Array(count).keys()].map((at) => new Vector3().fromBufferAttribute(shape.getAttribute("position"), from + at));

describe("bevelledCube", () => {
  const { tiles, body } = bevelledCube(FACES, CUT);

  it("has 6 picture faces with cut corners, then 12 bevel strips and 8 hexagon corners in one group", () => {
    const triangles = (sides: number) => (sides - 2) * 3;
    expect(tiles.groups.map((group) => [group.count, group.materialIndex])).toEqual([
      ...FACES.map((_, face) => [triangles(8), face]),
      [12 * triangles(4) + 8 * triangles(6), 6],
    ]);
  });

  it("faces every triangle outward, so none is hidden from the outside", () => {
    for (const shape of [tiles, body]) {
      const all = corners(shape);
      for (let start = 0; start < all.length; start += 3) {
        const [a, b, c] = all.slice(start, start + 3);
        const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
        expect(normal.dot(a.clone().add(b).add(c))).toBeGreaterThan(0);
      }
    }
  });

  it("keeps every tile on the cube's surface", () => {
    for (const corner of corners(tiles)) expect(Math.max(...corner.toArray().map(Math.abs))).toBeLessThanOrEqual(0.5 + 1e-6);
  });

  it("leaves a seam between a face and the bevels around it", () => {
    const { start, count } = tiles.groups[0];
    const bevels = tiles.groups[6];
    const face = corners(tiles, start, count);
    const gap = Math.min(...corners(tiles, bevels.start, bevels.count).flatMap((bevel) => face.map((corner) => corner.distanceTo(bevel))));
    // Measured across the bend between a face and a bevel, so a little under the seam itself.
    expect(gap).toBeGreaterThan(CUT.seam * 0.8);
  });

  it("lays each face's picture upright: right and up on the picture are right and up on the face", () => {
    const uv = tiles.getAttribute("uv");
    FACES.forEach(({ right, up }, face) => {
      const { start, count } = tiles.groups[face];
      const points = corners(tiles, start, count);
      const most = (score: (at: number) => number) => [...points.keys()].reduce((best, at) => (score(at) > score(best) ? at : best), 0);
      expect(points[most((at) => uv.getX(start + at))].dot(new Vector3(...right))).toBeCloseTo(Math.max(...points.map((p) => p.dot(new Vector3(...right)))));
      expect(points[most((at) => uv.getY(start + at))].dot(new Vector3(...up))).toBeCloseTo(Math.max(...points.map((p) => p.dot(new Vector3(...up)))));
    });
  });
});
