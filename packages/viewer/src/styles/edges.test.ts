import { BoxGeometry, SphereGeometry } from "three";
import { describe, expect, it } from "vitest";
import { edgesOf } from "./edges.ts";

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

  it("puts the longest first, so that a small picture can leave out the short ones", () => {
    const { lengths } = edgesOf(new BoxGeometry(1, 2, 3)).userData as { lengths: Float32Array };
    expect([...lengths]).toEqual([3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1]);
  });
});
