import { TOUR_MOVES } from "@kinemate/schema";
import { Vector3 } from "three";
import { describe, expect, test } from "vitest";
import type { CameraPose } from "./camera-pose";
import { glidePose, SHOT_ROOM, shotPose } from "./tour-camera";

/** A camera 2 m in front of a part at the origin, a little above it, with Z up. */
const base: CameraPose = { position: [0, -2, 0.5], target: [0, 0, 0] };
const UP = [0, 0, 1];
const v = (point: readonly number[]) => new Vector3(...point);
const distanceOf = (pose: CameraPose) => v(pose.position).distanceTo(v(pose.target));
const heightOf = (pose: CameraPose) => v(pose.position).sub(v(pose.target)).normalize().z;
const far = v(base.position).length() * SHOT_ROOM;

describe("tour camera moves", () => {
  test("a push comes closer and a pull goes back, looking at the same point", () => {
    const [push0, push1] = [shotPose(base, "push", 0, UP), shotPose(base, "push", 1, UP)];
    expect(distanceOf(push1)).toBeLessThan(distanceOf(push0));
    expect(push1.target).toEqual(base.target);
    expect(distanceOf(shotPose(base, "pull", 1, UP))).toBeGreaterThan(distanceOf(shotPose(base, "pull", 0, UP)));
  });

  test("an orbit circles round at one distance and one height", () => {
    const [a, b] = [shotPose(base, "orbit", 0, UP), shotPose(base, "orbit", 1, UP)];
    expect(distanceOf(a)).toBeCloseTo(far);
    expect(distanceOf(b)).toBeCloseTo(far);
    expect(a.position[2]).toBeCloseTo(b.position[2]);
    expect(a.position[0]).toBeLessThan(0);
    expect(b.position[0]).toBeGreaterThan(0);
  });

  test("a crane rises, and a slide travels sideways looking the same way", () => {
    expect(heightOf(shotPose(base, "crane", 1, UP))).toBeGreaterThan(heightOf(shotPose(base, "crane", 0, UP)));
    const [a, b] = [shotPose(base, "slide", 0, UP), shotPose(base, "slide", 1, UP)];
    expect(b.target[0] - a.target[0]).toBeGreaterThan(0.3);
    expect(v(b.position).sub(v(b.target)).normalize().distanceTo(v(a.position).sub(v(a.target)).normalize())).toBeCloseTo(0);
  });

  test("every move moves slowly at its ends and stays near the framing it starts from", () => {
    for (const move of TOUR_MOVES) {
      const [start, soon, middle] = [shotPose(base, move, 0, UP), shotPose(base, move, 0.02, UP), shotPose(base, move, 0.5, UP)];
      expect(v(soon.position).distanceTo(v(start.position))).toBeLessThan(0.01);
      expect(v(middle.position).distanceTo(v(base.position))).toBeLessThan(1);
    }
  });

  test("a machine drawn with Y up orbits round Y, and a camera straight above still cranes and slides", () => {
    const yUp: CameraPose = { position: [0, 0.5, 2], target: [0, 0, 0] };
    const [a, b] = [shotPose(yUp, "orbit", 0, [0, 1, 0]), shotPose(yUp, "orbit", 1, [0, 1, 0])];
    expect(a.position[1]).toBeCloseTo(b.position[1]);
    const above: CameraPose = { position: [0, 0, 3], target: [0, 0, 0] };
    for (const move of ["crane", "slide"] as const) expect(shotPose(above, move, 1, UP).position.every(Number.isFinite)).toBe(true);
  });
});

describe("tour glide", () => {
  test("it starts at one shot and ends at the next, swinging round rather than through", () => {
    const to: CameraPose = { position: [3, 0, 1], target: [1, 0, 0] };
    expect(glidePose(base, to, 0).position.map((n) => +n.toFixed(6) || 0)).toEqual(base.position);
    expect(glidePose(base, to, 1).position.map((n) => +n.toFixed(6) || 0)).toEqual(to.position);
    const middle = glidePose(base, to, 0.5);
    expect(distanceOf(middle)).toBeGreaterThan(Math.min(distanceOf(base), distanceOf(to)) - 1e-9);
  });
});
