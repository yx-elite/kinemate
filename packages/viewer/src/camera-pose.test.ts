import { Euler, Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { placeOf, poseIn } from "./camera-pose.ts";

/** A Y-up drawing stood upright and turned a quarter to its front, as the stage places one. */
const TURNED = new Matrix4().makeRotationFromEuler(new Euler(Math.PI / 2, 0, -Math.PI / 2, "ZYX"));

describe("camera poses", () => {
  it("gives back the same camera after a trip into the machine's frame and out", () => {
    const [position, target] = [new Vector3(3, -2, 1.5), new Vector3(0.1, 0, 0.5)];
    const back = placeOf(TURNED, poseIn(TURNED, position, target));
    expect(back.position.distanceTo(position)).toBeLessThan(1e-12);
    expect(back.target.distanceTo(target)).toBeLessThan(1e-12);
  });

  it("keeps a pose on the machine when it stands up and turns: the camera looks at the same side of the drawing", () => {
    // A camera above a Y-up drawing, and one in front of its +Z side, saved while it lay flat.
    const above = poseIn(new Matrix4(), new Vector3(0, 5, 0), new Vector3(0, 1, 0));
    const atZ = poseIn(new Matrix4(), new Vector3(0, 0, 5), new Vector3());
    // Stood upright, its +Y is the scene's up; turned to its front, its +Z faces the scene's -X.
    const fromAbove = placeOf(TURNED, above);
    expect(fromAbove.position.distanceTo(new Vector3(0, 0, 5))).toBeLessThan(1e-12);
    expect(fromAbove.target.distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-12);
    expect(placeOf(TURNED, atZ).position.distanceTo(new Vector3(-5, 0, 0))).toBeLessThan(1e-12);
  });
});
