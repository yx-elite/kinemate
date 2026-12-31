import { Box3, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { type CompareMeasure, dimensionsOf, measurable } from "./compare-measure.ts";

const [WIDTH, HEIGHT] = [800, 600];
/** A camera in front of the machine, a little above it and to its right, that looks at its middle: Z is up. */
const camera = new PerspectiveCamera(40, WIDTH / HEIGHT, 0.1, 100);
camera.up.set(0, 0, 1);
camera.position.set(2, -5, 3);
camera.lookAt(0, 0, 0.5);
camera.updateMatrixWorld(true);

/** A box one metre deep and high with its middle at `x`, `y`, `z`, and `long` along X. */
const box = (x = 0, y = 0, z = 0.5, long = 1) => new Box3().setFromCenterAndSize(new Vector3(x, y, z), new Vector3(long, 1, 1));
const place = { old: ["Line/Cabinet:1"], new: ["Line/Cabinet:1"] };
const mm = (value: number) => `${Math.round(value)} mm`;
const went: CompareMeasure = { ...place, shows: "went", is: mm };
const size: CompareMeasure = { ...place, shows: "size", is: mm, was: (value) => `was ${mm(value)}` };
const drawn = (what: CompareMeasure, old: Box3, now: Box3) => dimensionsOf(what, old, now, camera, WIDTH, HEIGHT);

describe("dimensionsOf", () => {
  it("says how far a thing went, on one line over its top", () => {
    const [line, ...more] = drawn(went, box(), box(0.3));
    expect(more).toEqual([]);
    expect(line).toMatchObject({ text: "300 mm", quiet: false });
    // It went to the right, so its new end is further right on the picture too.
    expect(line!.edges[1].x).toBeGreaterThan(line!.edges[0].x);
    for (const end of [0, 1] as const) expect(line!.line[end].y).toBeLessThan(line!.edges[end].y);
  });

  it("measures from the side a thing left, where its old place still shows", () => {
    const right = drawn(went, box(), box(0.3))[0]!.edges;
    const left = drawn(went, box(0.3), box())[0]!.edges;
    expect(right[0].x).toBeLessThan(left[0].x - 100);
  });

  it("stands beside a thing that went up or down, at its top", () => {
    const [low, high] = [box(), box(0, 0, 0.7)];
    const [up, down] = [drawn(went, low, high)[0]!, drawn(went, high, low)[0]!];
    for (const { text, line, edges } of [up, down]) {
      expect(text).toBe("200 mm");
      expect(line[0].x).toBeGreaterThan(edges[0].x);
    }
    // Between the two tops both times, and not between the feet, which the machine hides.
    expect(down.edges[0].y).toBeCloseTo(up.edges[1].y);
    expect(up.edges[1].y).toBeLessThan(HEIGHT / 2);
  });

  it("stands beside a small thing too, which the camera is near to", () => {
    // A screw, looked at from a hand's breadth away.
    const near = new PerspectiveCamera(40, WIDTH / HEIGHT, 0.001, 100);
    near.up.set(0, 0, 1);
    near.position.set(0.15, 0.04, 0.1);
    near.lookAt(0, 0, 0);
    near.updateMatrixWorld(true);
    const screw = (z: number) => new Box3().setFromCenterAndSize(new Vector3(0, 0, z), new Vector3(0.02, 0.02, 0.02));
    const [line, ...more] = dimensionsOf(went, screw(0), screw(-0.022), near, WIDTH, HEIGHT);
    expect(more).toEqual([]);
    expect(line).toMatchObject({ text: "22 mm" });
    expect(line!.line[0].x).toBeGreaterThan(line!.edges[0].x);
    expect(line!.edges[1].y).toBeGreaterThan(line!.edges[0].y);
  });

  it("says the new length of a longer part, and quietly the old one nearer to it", () => {
    const [now, before] = drawn(size, box(), box(0.1, 0, 0.5, 1.2));
    expect(now).toMatchObject({ text: "1200 mm", quiet: false });
    expect(before).toMatchObject({ text: "was 1000 mm", quiet: true });
    expect(now!.line[0].y).toBeLessThan(before!.line[0].y);
  });

  it("draws nothing once an end is behind the camera", () => {
    expect(drawn(went, box(0, -12), box(0.3, -12))).toEqual([]);
  });
});

describe("measurable", () => {
  it("needs a difference a line can show, and the thing in both files", () => {
    expect(measurable(went, box(), box(0.3))).toBe(true);
    expect(measurable(went, box(), box(0.0001))).toBe(false);
    // Somewhere else, but as long as before.
    expect(measurable(size, box(), box(0.3))).toBe(false);
    expect(measurable(size, new Box3(), box())).toBe(false);
  });
});
