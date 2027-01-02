import { BoxGeometry, BufferGeometry, Float32BufferAttribute, SphereGeometry } from "three";
import { describe, expect, it } from "vitest";
import { edgesOf, linesOf } from "./edges.ts";

/** How strong the line of each edge is, from 0, for one that shows only as an outline, to 1. */
function strengths(shape: Parameters<typeof edgesOf>[0]) {
  const look = edgesOf(shape).getAttribute("kmLookA");
  // Four corners to a strip.
  return Array.from({ length: look.count / 4 }, (_, edge) => look.getW(edge * 4));
}

describe("edgesOf", () => {
  it("draws the twelve edges of a box, and none across its faces", () => {
    expect(strengths(new BoxGeometry(1, 2, 3))).toEqual(Array(12).fill(1));
  });

  it("draws a ball by its outline alone", () => {
    const found = strengths(new SphereGeometry(1, 24, 16));
    expect(found.length).toBeGreaterThan(100);
    expect(new Set(found)).toEqual(new Set([0]));
  });

  it("draws only the two rims of a shallow cone, such as the flange of a nut", () => {
    // Half as many points at its inner rim, so that its triangles lie more and less askew.
    const [inner, slope] = [50, Math.PI / 9];
    const [places, normals, index]: number[][] = [[], [], []];
    const add = (r: number, angle: number) => {
      places.push(r * Math.cos(angle), r * Math.sin(angle), -r * Math.tan(slope));
      normals.push(Math.sin(slope) * Math.cos(angle), Math.sin(slope) * Math.sin(angle), Math.cos(slope));
    };
    for (let k = 0; k < inner; k++) add(0.5, (2 * Math.PI * k) / inner);
    for (let k = 0; k < 2 * inner; k++) add(1, (Math.PI * k) / inner);
    for (let k = 0; k < inner; k++) {
      const [a, b, out] = [k, (k + 1) % inner, inner + 2 * k];
      const last = inner + ((2 * k + 2) % (2 * inner));
      index.push(a, out, out + 1, a, out + 1, b, b, out + 1, last);
    }
    const cone = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(places, 3)).setAttribute("normal", new Float32BufferAttribute(normals, 3)).setIndex(index);
    const found = strengths(cone);
    expect(found.filter((one) => one === 1)).toHaveLength(3 * inner);
    expect(new Set(found)).toEqual(new Set([0, 1]));
  });

  it("puts the longest first, so that a small picture can leave out the short ones", () => {
    const { lengths } = edgesOf(new BoxGeometry(1, 2, 3)).userData as { lengths: Float32Array };
    expect([...lengths]).toEqual([3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1]);
  });
});

it("keeps the lines of a drawing where they are, the longest first, and seen from both sides", () => {
  const strips = linesOf(new Float32Array([0, 0, 0, 10, 0, 0, 10, 0, 0, 10, 2000, 0]));
  const { far, lengths } = strips.userData as { far: number; lengths: Float32Array };
  expect([far, ...lengths]).toEqual([2000, 2000, 10]);
  const [start, end, look] = ["position", "kmEnd", "kmLookB"].map((name) => strips.getAttribute(name)!);
  for (const [strip, [from, to]] of [[[10, 0], [10, 2000]], [[0, 0], [10, 0]]].entries()) {
    expect(start!.getX(strip * 4) * far).toBeCloseTo(from![0]!, 0);
    expect(end!.getX(strip * 4) * far).toBeCloseTo(to![0]!, 0);
    expect(end!.getY(strip * 4) * far).toBeCloseTo(to![1]!, 0);
  }
  expect(look!.getW(0)).toBe(1);
});
